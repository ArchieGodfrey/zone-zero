import {
  DoubleSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RGBAFormat,
  ShadowMaterial,
  type Object3D,
} from 'three';
import { BUILDING, CELL, OPEN, PARK, ROAD, WATER } from '../map/grid.ts';
import type { MapData, Pt, RoadKind } from '../map/types.ts';
import { BARRICADE } from '../sim/config.ts';
import { UNREACHED } from '../sim/flowfield.ts';
import type { World } from '../sim/world.ts';
import { COLOR, WORLD } from './palette.ts';
import { Sketch } from './sketch.ts';

export type DebugOverlay = 'off' | 'terrain' | 'zombies' | 'routes';

/** Asphalt width, then the pavement drawn wider underneath it. */
const ROAD_WIDTH: Record<RoadKind, number> = { major: 11, minor: 7, local: 4.5, path: 1.8 };
const PAVEMENT_EXTRA: Record<RoadKind, number> = { major: 4, minor: 3.5, local: 2.5, path: 0 };
const ROAD_ORDER: RoadKind[] = ['path', 'local', 'minor', 'major'];

const TINT_REFRESH_MS = 300;
const THREAT_RADIUS_CELLS = 6;
const BARRICADE_HEIGHT_M = 1.4;
const ORDER_EDGE_M = 1.2;
const OVERLAY_Z = 0.05;
const SHADOW_OPACITY = 0.32;

// rgba per directive code (0 = zone-wide, which is not tinted).
const DIRECTIVE_RGBA: [number, number, number, number][] = [
  [0, 0, 0, 0],
  [143, 184, 255, 34],
  [79, 209, 197, 60],
  [255, 201, 77, 64],
  [0, 0, 0, 0],
];

/**
 * Never seen: black. Seen before but unwatched: a heavy blue-grey veil, heavier at night. Watched:
 * clear, with a pale rim where sight ends so the edge of what you can see is unmistakable.
 */
const UNEXPLORED: [number, number, number, number] = [5, 7, 11, 238];
const OUTSIDE: [number, number, number, number] = [4, 5, 8, 190];
/** Remembered but unwatched ground is dark, so what someone can see stands out like headlights. */
/** By day nothing is hidden in a district you know; at night the unwatched streets darken to this. */
const UNWATCHED_ALPHA = [0, 150] as const;
const UNWATCHED_RGB = [10, 13, 22] as const;
const VISION_RIM: [number, number, number, number] = [175, 210, 255, 95];
const RIM_CELLS = 2;
const NIGHT_ALPHA = 105;
/** Street lamps stand about every this many cells along the roads, each lighting a pool this wide. */
const LAMP_SPACING_CELLS = 9;
const LAMP_RADIUS_CELLS = 3;
/** Lit windows spill a smaller pool onto the street outside an occupied home. */
const WINDOW_RADIUS_CELLS = 2;
const WINDOW_LIGHT = 150;
const LAMP_RGB = [255, 178, 96] as const;
const LAMP_ALPHA = 90;
const LIGHT_REFRESH_MS = 3000;

const TERRAIN_RGBA: Record<number, [number, number, number, number]> = {
  [OPEN]: [60, 60, 60, 120],
  [ROAD]: [150, 150, 150, 160],
  [PARK]: [60, 160, 80, 160],
  [BUILDING]: [140, 40, 40, 200],
  [WATER]: [40, 90, 200, 200],
};

const NIGHT_GROUND = new Color(0x6a78a0);
const WHITE = new Color(0xffffff);
const TWILIGHT_GROUND = new Color(0xe0a080);

/**
 * Everything on the ground: the map itself (unlit, tinted for the time of day), a shadow catcher,
 * the per-cell overlay for fog, directives and threat, the cordon line, then barricades and
 * checkpoints authority on it.
 */
export class Ground {
  readonly marks = new Sketch({ renderOrder: 4 });
  readonly preview = new Sketch({ renderOrder: 5 });
  private readonly map = new Sketch({ opaque: true, renderOrder: -100 });
  private readonly border = new Sketch({ renderOrder: 3 });
  /** The edges of every area with its own order, in the order's colour. */
  private readonly orders = new Sketch({ renderOrder: 3 });
  private directiveVersion = -1;
  private readonly overlay: DataTexture;
  private readonly overlayPixels: Uint8Array;
  private readonly threat: Uint8Array;
  private readonly barricadeMaterial = new MeshLambertMaterial();
  private readonly barricadeBox = new BoxGeometry(CELL, BARRICADE_HEIGHT_M, CELL).translate(0, BARRICADE_HEIGHT_M / 2, 0);
  private barricades: InstancedMesh;
  private readonly parent: Object3D;
  private tintedAt = -Infinity;
  private barricadeVersion = -1;
  private zoneVersion = -1;
  private lastDebug: DebugOverlay = 'off';
  private readonly light: Uint8Array;
  private lightAt = -Infinity;
  private lampCells: number[] | null = null;

  constructor(parent: Object3D, w: World) {
    this.parent = parent;
    drawMap(this.map, w.map);
    this.map.end();

    const { grid } = w;
    this.overlayPixels = new Uint8Array(grid.w * grid.h * 4);
    this.overlay = new DataTexture(this.overlayPixels, grid.w, grid.h, RGBAFormat);
    this.overlay.magFilter = LinearFilter;
    this.overlay.minFilter = LinearFilter;
    this.overlay.needsUpdate = true;
    this.threat = new Uint8Array(grid.w * grid.h);
    this.light = new Uint8Array(grid.w * grid.h);
    const overlayMesh = new Mesh(gridQuad(grid.w * CELL, grid.h * CELL, OVERLAY_Z), new MeshBasicMaterial({ map: this.overlay, transparent: true, depthWrite: false, side: DoubleSide }));
    overlayMesh.renderOrder = 2;
    overlayMesh.frustumCulled = false;

    const shadows = new Mesh(new PlaneGeometry(w.map.size, w.map.size).rotateX(-Math.PI / 2).translate(w.map.size / 2, 0.02, w.map.size / 2), new ShadowMaterial({ opacity: SHADOW_OPACITY, depthWrite: false }));
    shadows.receiveShadow = true;
    shadows.renderOrder = 1;

    this.barricades = this.makeBarricades(64);
    parent.add(this.map.mesh, shadows, overlayMesh, this.border.mesh, this.orders.mesh, this.marks.mesh, this.preview.mesh);
  }

  /** Night darkens the unlit ground the way the lights darken everything standing on it; twilight warms it. */
  setLight(dark: number, twilight: number): void {
    (this.map.mesh.material as MeshBasicMaterial).color.copy(WHITE).lerp(NIGHT_GROUND, dark).lerp(TWILIGHT_GROUND, twilight * 0.5);
  }

  sync(w: World, debug: DebugOverlay, now: number): void {
    if (w.zoneVersion !== this.zoneVersion) {
      this.zoneVersion = w.zoneVersion;
      this.drawBorder(w);
      this.tintedAt = -Infinity;
    }
    if (w.directiveVersion !== this.directiveVersion) {
      this.directiveVersion = w.directiveVersion;
      this.drawOrders(w);
    }
    if (w.barricadeVersion !== this.barricadeVersion) {
      this.barricadeVersion = w.barricadeVersion;
      this.drawBarricades(w);
    }
    if (now - this.tintedAt > TINT_REFRESH_MS || debug !== this.lastDebug) {
      this.tintedAt = now;
      this.lastDebug = debug;
      this.drawOverlay(w, debug);
    }
  }

  private drawOverlay(w: World, debug: DebugOverlay): void {
    const { grid } = w;
    const px = this.overlayPixels;
    px.fill(0);
    if (debug === 'off') this.stampThreat(w);
    if (w.dark > 0.05) this.stampLight(w);
    const unwatched = Math.round(UNWATCHED_ALPHA[0] + UNWATCHED_ALPHA[1] * w.dark);
    const night = Math.round(NIGHT_ALPHA * w.dark);
    for (let i = 0; i < grid.terrain.length; i++) {
      const o = i * 4;
      if (debug === 'terrain') {
        px.set(grid.barricade[i] > 0 ? [230, 180, 60, 230] : TERRAIN_RGBA[grid.terrain[i]], o);
      } else if (debug === 'zombies') {
        const d = w.zombieField.dist[i];
        if (d !== UNREACHED) px.set([255, 40, 40, Math.max(0, 200 - d / 6)], o);
      } else if (debug === 'routes') {
        if (grid.solid(i)) continue;
        const d = w.exitField.dist[i];
        px.set(d === UNREACHED ? [200, 60, 255, 180] : [60, 150, 255, 40 + ((d / 4) % 100)], o);
      } else if (!grid.inZone(i)) {
        px.set(w.explored[i] ? OUTSIDE : UNEXPLORED, o);
      } else if (!w.explored[i]) {
        px.set(UNEXPLORED, o);
      } else if (!w.visible[i]) {
        // Ground you remember but can't see right now goes dark: only what someone can see is lit.
        // An area order shows through the fog too, as a faint wash.
        const dir = DIRECTIVE_RGBA[w.directiveGrid[i]];
        const l = w.dark > 0.05 && w.knownCells[i] ? (this.light[i] / 255) * w.dark : 0;
        if (dir[3] > 0) px.set([(UNWATCHED_RGB[0] + dir[0]) >> 1, (UNWATCHED_RGB[1] + dir[1]) >> 1, (UNWATCHED_RGB[2] + dir[2]) >> 1, unwatched], o);
        else if (l > 0) px.set([lerp(UNWATCHED_RGB[0], LAMP_RGB[0], l), lerp(UNWATCHED_RGB[1], LAMP_RGB[1], l), lerp(UNWATCHED_RGB[2], LAMP_RGB[2], l), Math.round(Math.max(unwatched * (1 - l), LAMP_ALPHA * l))], o);
        else px.set([UNWATCHED_RGB[0], UNWATCHED_RGB[1], UNWATCHED_RGB[2], unwatched], o);
      } else if (atVisionEdge(w, i)) {
        px.set(VISION_RIM, o);
      } else {
        const t = this.threat[i];
        const dir = DIRECTIVE_RGBA[w.directiveGrid[i]];
        if (t > 0) px.set([255, 60, 50, Math.max(dir[3], t)], o);
        else if (dir[3] > 0) px.set(dir, o);
        else if (night > 0 && this.light[i] > 0) px.set([...LAMP_RGB, Math.round((this.light[i] / 255) * LAMP_ALPHA * 0.6 * w.dark)], o);
        else if (night > 0) px.set([12, 22, 48, night], o);
      }
    }
    this.overlay.needsUpdate = true;
  }

  /**
   * Street lamps and lit windows in the districts you know: small warm pools, so the streets read
   * at night outside anyone's sight. Lamps are fixed; windows follow who is home.
   */
  private stampLight(w: World): void {
    const now = performance.now();
    if (now - this.lightAt < LIGHT_REFRESH_MS) return;
    this.lightAt = now;
    const { grid } = w;
    this.lampCells ??= lampCells(grid);
    const l = this.light;
    l.fill(0);
    const pool = (cell: number, r: number, strength: number) => {
      const cx = cell % grid.w;
      const cy = Math.floor(cell / grid.w);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx;
          const y = cy + dy;
          if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
          const d = Math.hypot(dx, dy) / (r + 0.5);
          if (d >= 1) continue;
          const c = y * grid.w + x;
          l[c] = Math.max(l[c], Math.round(strength * (1 - d * d)));
        }
      }
    };
    const known = (c: number) => w.knownCells.length === 0 || w.knownCells[c] === 1;
    for (const c of this.lampCells) if (known(c)) pool(c, LAMP_RADIUS_CELLS, 255);
    for (const h of w.homes) {
      if (!h.active || h.breached || h.residents + h.incubating.length === 0 || !known(h.cell)) continue;
      pool(h.cell, WINDOW_RADIUS_CELLS, WINDOW_LIGHT);
    }
  }

  /** Paints a soft red halo around every zombie so danger reads on the streets themselves. */
  private stampThreat(w: World): void {
    const { grid } = w;
    const t = this.threat;
    t.fill(0);
    const r = THREAT_RADIUS_CELLS;
    for (const z of w.zombies) {
      if (!z.visible) continue;
      const cx = Math.floor(z.x / CELL);
      const cy = Math.floor(z.y / CELL);
      for (let dy = -r; dy <= r; dy++) {
        const y = cy + dy;
        if (y < 0 || y >= grid.h) continue;
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx;
          if (x < 0 || x >= grid.w) continue;
          const falloff = 1 - Math.hypot(dx, dy) / (r + 1);
          if (falloff <= 0) continue;
          const i = y * grid.w + x;
          t[i] = Math.min(140, t[i] + falloff * 55);
        }
      }
    }
  }

  private drawBorder(w: World): void {
    const z = w.grid.zone;
    const x0 = z.x0 * CELL;
    const y0 = z.y0 * CELL;
    const x1 = Math.min(w.map.size, z.x1 * CELL);
    const y1 = Math.min(w.map.size, z.y1 * CELL);
    const corners: Pt[] = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    this.border.begin().line(corners, 0.12, 3, COLOR.border, 0.85, true).end();
  }

  /** Outlines each area order along the cell edges where the directive changes. */
  private drawOrders(w: World): void {
    const { grid } = w;
    const code = w.directiveGrid;
    const s = this.orders.begin();
    const z = grid.zone;
    const edge = (c: number, x0: number, y0: number, x1: number, y1: number) => {
      const [r, g, b] = DIRECTIVE_RGBA[c];
      s.segment(x0, y0, x1, y1, 0.12, ORDER_EDGE_M, (r << 16) | (g << 8) | b, 0.9);
    };
    for (let y = z.y0; y < z.y1; y++) {
      for (let x = z.x0; x < z.x1; x++) {
        const i = y * grid.w + x;
        const here = code[i];
        const right = x + 1 < z.x1 ? code[i + 1] : 0;
        const below = y + 1 < z.y1 ? code[i + grid.w] : 0;
        if (here !== right && (here || right)) edge(here || right, (x + 1) * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL);
        if (here !== below && (here || below)) edge(here || below, x * CELL, (y + 1) * CELL, (x + 1) * CELL, (y + 1) * CELL);
        if (here && x === z.x0) edge(here, x * CELL, y * CELL, x * CELL, (y + 1) * CELL);
        if (here && y === z.y0) edge(here, x * CELL, y * CELL, (x + 1) * CELL, y * CELL);
      }
    }
    s.end();
  }

  private drawBarricades(w: World): void {
    const { grid } = w;
    const cells: number[] = [];
    for (let i = 0; i < grid.barricade.length; i++) if (grid.barricade[i] > 0) cells.push(i);
    if (cells.length > this.barricades.instanceMatrix.count) {
      this.parent.remove(this.barricades);
      this.barricades.dispose();
      this.barricades = this.makeBarricades(cells.length * 2);
    }
    const m = new Matrix4();
    const strong = new Color(COLOR.barricadeTop);
    const weak = new Color(COLOR.barricadeWeak);
    cells.forEach((cell, k) => {
      m.makeTranslation(grid.centreX(cell), 0, grid.centreY(cell));
      this.barricades.setMatrixAt(k, m);
      this.barricades.setColorAt(k, grid.barricade[cell] <= BARRICADE.weakBelow ? weak : strong);
    });
    this.barricades.count = cells.length;
    this.barricades.instanceMatrix.needsUpdate = true;
    if (this.barricades.instanceColor) this.barricades.instanceColor.needsUpdate = true;
  }

  private makeBarricades(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.barricadeBox, this.barricadeMaterial, capacity);
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mesh.setColorAt(0, new Color(COLOR.barricadeTop));
    this.parent.add(mesh);
    return mesh;
  }

}

/** A flat quad over the grid whose texture rows run north to south, matching grid rows. */
function gridQuad(width: number, depth: number, y: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, y, 0, width, y, 0, width, y, depth, 0, y, 0, width, y, depth, 0, y, depth]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2));
  return g;
}

/** The flat world, painter's order: ground, parks, water, pavements and roads. */
function drawMap(s: Sketch, map: MapData): void {
  s.begin();
  s.rect(0, 0, map.size, map.size, 0, WORLD.ground);
  for (const p of map.parks) s.poly(p, 0, WORLD.park);
  for (const p of map.parks) if (p.length >= 3) s.line(p, 0, 1.2, WORLD.parkEdge, 1, true, false);

  for (const r of map.rivers) s.line(r.pts, 0, r.width + 4, WORLD.shore);
  for (const p of map.water) if (p.length >= 3) s.line(p, 0, 4, WORLD.shore, 1, true);
  for (const p of map.water) s.poly(p, 0, WORLD.water);
  for (const r of map.rivers) s.line(r.pts, 0, r.width, WORLD.water);

  // Pavements first, all together, so asphalt laid over them joins cleanly at junctions.
  for (const kind of ROAD_ORDER) {
    if (PAVEMENT_EXTRA[kind] === 0) continue;
    for (const pts of roadsOf(map, kind)) s.line(pts, 0, ROAD_WIDTH[kind] + PAVEMENT_EXTRA[kind], WORLD.pavement);
  }
  for (const pts of roadsOf(map, 'path')) s.line(pts, 0, ROAD_WIDTH.path, WORLD.path);
  for (const kind of ROAD_ORDER) {
    if (kind === 'path') continue;
    for (const pts of roadsOf(map, kind)) s.line(pts, 0, ROAD_WIDTH[kind], kind === 'major' ? WORLD.majorRoad : WORLD.road);
  }
  for (const pts of roadsOf(map, 'major')) s.line(pts, 0, 0.35, WORLD.roadMarking, 1, false, false);
}

function atVisionEdge(w: World, i: number): boolean {
  const gw = w.grid.w;
  const v = w.visible;
  for (let d = 1; d <= RIM_CELLS; d++) {
    if (v[i - d] === 0 || v[i + d] === 0 || v[i - d * gw] === 0 || v[i + d * gw] === 0) return true;
  }
  return false;
}

const roadsOf = (map: MapData, kind: RoadKind) => map.roads.filter((r) => r.kind === kind).map((r) => r.pts);

const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

/** One lamp to every block of road: the road cell nearest each block's middle. */
function lampCells(grid: { w: number; h: number; terrain: Uint8Array | number[] }): number[] {
  const out: number[] = [];
  const n = LAMP_SPACING_CELLS;
  for (let by = 0; by < grid.h; by += n) {
    for (let bx = 0; bx < grid.w; bx += n) {
      let best = -1;
      let bestD = Infinity;
      for (let y = by; y < Math.min(grid.h, by + n); y++) {
        for (let x = bx; x < Math.min(grid.w, bx + n); x++) {
          const c = y * grid.w + x;
          if (grid.terrain[c] !== ROAD) continue;
          const d = (x - bx - n / 2) ** 2 + (y - by - n / 2) ** 2;
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
      }
      if (best >= 0) out.push(best);
    }
  }
  return out;
}
