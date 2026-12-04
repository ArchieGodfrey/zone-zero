import type { MapData, Pt, RoadKind } from './types.ts';

export const CELL = 3;

export const OPEN = 0;
export const ROAD = 1;
export const PARK = 2;
export const BUILDING = 3;
export const WATER = 4;

export const ROAD_WIDTH: Record<RoadKind, number> = { major: 14, minor: 9, local: 6, path: 3 };

// The flow-field heap packs a cell index below this into each key.
export const MAX_CELLS = 1 << 21;

/** Half-open cell rectangle: x0 <= x < x1. */
export interface CellRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export class Grid {
  readonly size: number;
  readonly w: number;
  readonly h: number;
  readonly terrain: Uint8Array;
  readonly barricade: Uint8Array;
  /** 1 where terrain is impassable or the cell is outside the quarantine zone. */
  readonly blocked: Uint8Array;
  /** 1 on the zone's boundary ring, where agents leave the zone. */
  readonly edge: Uint8Array;
  zone: CellRect;

  constructor(size: number) {
    this.size = size;
    this.w = this.h = Math.ceil(size / CELL);
    if (this.w * this.h > MAX_CELLS) throw new Error(`map too large: ${size}m`);
    const n = this.w * this.h;
    this.terrain = new Uint8Array(n);
    this.barricade = new Uint8Array(n);
    this.blocked = new Uint8Array(n);
    this.edge = new Uint8Array(n);
    this.zone = { x0: 0, y0: 0, x1: this.w, y1: this.h };
  }

  setZone(zone: CellRect): void {
    this.zone = zone;
    const { x0, y0, x1, y1 } = zone;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        const inside = x >= x0 && x < x1 && y >= y0 && y < y1;
        this.blocked[i] = !inside || this.terrain[i] >= BUILDING ? 1 : 0;
        this.edge[i] = inside && (x === x0 || y === y0 || x === x1 - 1 || y === y1 - 1) ? 1 : 0;
      }
    }
  }

  cellAt(x: number, y: number): number {
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    if (cx < 0 || cy < 0 || cx >= this.w || cy >= this.h) return -1;
    return cy * this.w + cx;
  }

  centreX(i: number): number {
    return ((i % this.w) + 0.5) * CELL;
  }

  centreY(i: number): number {
    return (Math.floor(i / this.w) + 0.5) * CELL;
  }

  inZone(i: number): boolean {
    if (i < 0) return false;
    const x = i % this.w;
    const y = Math.floor(i / this.w);
    const z = this.zone;
    return x >= z.x0 && x < z.x1 && y >= z.y0 && y < z.y1;
  }

  pointInZone(x: number, y: number): boolean {
    return this.inZone(this.cellAt(x, y));
  }

  solid(i: number): boolean {
    return this.blocked[i] === 1;
  }

  open(i: number): boolean {
    return this.blocked[i] === 0 && this.barricade[i] === 0;
  }

  isEdge(i: number): boolean {
    return this.edge[i] === 1;
  }

  nearestOpen(i: number, maxRadius = 20): number {
    if (i < 0) return -1;
    const x0 = i % this.w;
    const y0 = Math.floor(i / this.w);
    for (let r = 0; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        const step = Math.abs(dy) === r ? 1 : 2 * r;
        for (let dx = -r; dx <= r; dx += step || 1) {
          const x = x0 + dx;
          const y = y0 + dy;
          if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
          const j = y * this.w + x;
          if (this.open(j)) return j;
        }
      }
    }
    return -1;
  }
}

export function buildGrid(map: MapData): Grid {
  const grid = new Grid(map.size);
  const paint = (value: number) => (i: number) => {
    grid.terrain[i] = value;
  };
  for (const p of map.parks) forEachCellInPolygon(grid, p, paint(PARK));
  for (const p of map.water) forEachCellInPolygon(grid, p, paint(WATER));
  for (const r of map.rivers) strokeLine(grid, r.pts, r.width, WATER);
  for (const b of map.buildings) forEachCellInPolygon(grid, b.pts, paint(BUILDING));
  // Roads last so bridges cross water and paths through building passages stay walkable.
  for (const r of map.roads) strokeLine(grid, r.pts, ROAD_WIDTH[r.kind], ROAD);
  grid.setZone(grid.zone);
  return grid;
}

const NEIGHBOUR_DX = [1, -1, 0, 0, 1, 1, -1, -1];
const NEIGHBOUR_DY = [0, 0, 1, -1, 1, -1, 1, -1];

/** The walkable cells touching a building's footprint: where people enter and zombies attack. */
export function doorCells(grid: Grid, pts: Pt[]): number[] {
  const doors = new Set<number>();
  forEachCellInPolygon(grid, pts, (i) => {
    if (grid.terrain[i] !== BUILDING) return;
    const x = i % grid.w;
    const y = (i - x) / grid.w;
    for (let k = 0; k < 8; k++) {
      const nx = x + NEIGHBOUR_DX[k];
      const ny = y + NEIGHBOUR_DY[k];
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const j = ny * grid.w + nx;
      if (grid.terrain[j] < BUILDING) doors.add(j);
    }
  });
  return [...doors];
}

const UNREACHED_ROAD = 0xffff;
const DOOR_SPACING_CELLS = 5;
const roadDistances = new WeakMap<Grid, Uint16Array>();

/** Cells from the nearest road, walking only through open ground; unreachable cells stay at the maximum. */
function roadDistance(grid: Grid): Uint16Array {
  const cached = roadDistances.get(grid);
  if (cached) return cached;
  const dist = new Uint16Array(grid.w * grid.h).fill(UNREACHED_ROAD);
  const queue = new Int32Array(grid.w * grid.h);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < dist.length; i++) {
    if (grid.terrain[i] !== ROAD) continue;
    dist[i] = 0;
    queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % grid.w;
    const y = (i - x) / grid.w;
    for (let k = 0; k < 4; k++) {
      const nx = x + NEIGHBOUR_DX[k];
      const ny = y + NEIGHBOUR_DY[k];
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const j = ny * grid.w + nx;
      if (grid.terrain[j] >= BUILDING || dist[j] !== UNREACHED_ROAD) continue;
      dist[j] = dist[i] + 1;
      queue[tail++] = j;
    }
  }
  roadDistances.set(grid, dist);
  return dist;
}

/**
 * A building's actual entrances: up to `count` cells beside its walls, nearest the street first,
 * kept a few cells apart so a big building's doors face different ways.
 */
export function entranceCells(grid: Grid, pts: Pt[], count: number): number[] {
  const dist = roadDistance(grid);
  const candidates = doorCells(grid, pts).sort((a, b) => dist[a] - dist[b] || a - b);
  const chosen: number[] = [];
  for (const c of candidates) {
    if (chosen.length >= count) break;
    const cx = c % grid.w;
    const cy = (c - cx) / grid.w;
    const near = chosen.some((d) => Math.max(Math.abs((d % grid.w) - cx), Math.abs(Math.floor(d / grid.w) - cy)) < DOOR_SPACING_CELLS);
    if (!near) chosen.push(c);
  }
  return chosen;
}

export function forEachCellInPolygon(grid: Grid, pts: Pt[], fn: (i: number) => void): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of pts) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const cy0 = Math.max(0, Math.floor(minY / CELL));
  const cy1 = Math.min(grid.h - 1, Math.floor(maxY / CELL));
  const xs: number[] = [];
  for (let cy = cy0; cy <= cy1; cy++) {
    const yc = (cy + 0.5) * CELL;
    xs.length = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > yc !== yj > yc) xs.push(xi + ((yc - yi) / (yj - yi)) * (xj - xi));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const cx0 = Math.max(0, Math.ceil(xs[k] / CELL - 0.5));
      const cx1 = Math.min(grid.w - 1, Math.floor(xs[k + 1] / CELL - 0.5));
      for (let cx = cx0; cx <= cx1; cx++) fn(cy * grid.w + cx);
    }
  }
}

function strokeLine(grid: Grid, pts: Pt[], width: number, value: number): void {
  // At least 0.75 cells so thin diagonal paths rasterise 4-connected.
  const r = Math.max(width / 2, CELL * 0.75);
  const r2 = r * r;
  for (let s = 0; s + 1 < pts.length; s++) {
    const [ax, ay] = pts[s];
    const [bx, by] = pts[s + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    const cx0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / CELL));
    const cx1 = Math.min(grid.w - 1, Math.floor((Math.max(ax, bx) + r) / CELL));
    const cy0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / CELL));
    const cy1 = Math.min(grid.h - 1, Math.floor((Math.max(ay, by) + r) / CELL));
    for (let cy = cy0; cy <= cy1; cy++) {
      const py = (cy + 0.5) * CELL;
      for (let cx = cx0; cx <= cx1; cx++) {
        const px = (cx + 0.5) * CELL;
        const t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
        const ex = ax + t * dx - px;
        const ey = ay + t * dy - py;
        if (ex * ex + ey * ey <= r2) grid.terrain[cy * grid.w + cx] = value;
      }
    }
  }
}
