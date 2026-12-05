import { MAX_CELLS, type Grid } from '../../map/grid.ts';

/** What it costs to go through a barricade rather than round it, against a road cell's 10. */
const BASH_COST = 600;
export const TERRAIN_COST = [16, 10, 13]; // OPEN, ROAD, PARK
export const DX = [1, -1, 0, 0, 1, 1, -1, -1];
export const DY = [0, 0, 1, -1, 1, -1, 1, -1];
export const UNREACHED = 0xffffffff;

/**
 * How a field treats barricades: 'block' walls them off (civilians), 'bash' makes them very
 * expensive so the field leads to the one worth breaking (zombies), 'ignore' climbs over (squads).
 */
export type BarricadeRule = 'block' | 'bash' | 'ignore';

/** Extra cost for entering every cell marked 1, e.g. cells something can see. */
export interface CostOverlay {
  cells: Uint8Array;
  cost: number;
}

/**
 * Multi-source Dijkstra distance field. Rebuilds can run in slices across ticks: `dist` keeps
 * serving the last finished field until the new one completes, so large maps don't stutter.
 */
export class FlowField {
  dist: Uint32Array;
  private back: Uint32Array;
  private readonly grid: Grid;
  private readonly rule: BarricadeRule;
  private readonly heap = new MinHeap();
  private maxDist = Infinity;
  private mask: Uint8Array | null = null;
  private overlay: CostOverlay | null = null;
  private running = false;
  private finished = false;

  constructor(grid: Grid, rule: BarricadeRule) {
    this.grid = grid;
    this.rule = rule;
    this.dist = new Uint32Array(grid.w * grid.h).fill(UNREACHED);
    this.back = new Uint32Array(grid.w * grid.h);
  }

  get busy(): boolean {
    return this.running;
  }

  /** True once any rebuild has completed, so `dist` holds a real field rather than all-unreached. */
  get ready(): boolean {
    return this.finished;
  }

  compute(sources: readonly number[], maxDist = Infinity, mask: Uint8Array | null = null, startCosts?: readonly number[]): void {
    this.begin(sources, maxDist, mask, startCosts);
    this.advance(Infinity);
  }

  /**
   * Starts a rebuild, abandoning any in progress. `mask`, if given, limits it to cells marked 1.
   * `startCosts[k]` gives source k a head start cost, making it less attractive than other sources.
   */
  begin(
    sources: readonly number[],
    maxDist = Infinity,
    mask: Uint8Array | null = null,
    startCosts?: readonly number[],
    overlay: CostOverlay | null = null,
  ): void {
    const { back, heap } = this;
    back.fill(UNREACHED);
    heap.clear();
    this.maxDist = maxDist;
    this.mask = mask;
    this.overlay = overlay;
    this.running = true;
    for (let k = 0; k < sources.length; k++) {
      const s = sources[k];
      const cost = startCosts?.[k] ?? 0;
      if (s < 0 || back[s] <= cost || !this.enterable(s)) continue;
      back[s] = cost;
      heap.push(cost * MAX_CELLS + s);
    }
  }

  /** Expands up to `budget` cells and returns how many it used; `busy` turns false once it goes live. */
  advance(budget: number): number {
    if (!this.running) return 0;
    const { grid, back: dist, heap, maxDist } = this;
    const { w, h } = grid;
    let expanded = 0;
    while (heap.size > 0 && expanded < budget) {
      const key = heap.pop();
      const u = key % MAX_CELLS;
      const d = (key - u) / MAX_CELLS;
      if (d > dist[u]) continue;
      if (d > maxDist) {
        heap.clear();
        break;
      }
      expanded++;
      const ux = u % w;
      const uy = (u - ux) / w;
      const step = this.stepCost(u);
      const diagonal = Math.round(step * 1.414);
      for (let k = 0; k < 8; k++) {
        const nx = ux + DX[k];
        const ny = uy + DY[k];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const v = ny * w + nx;
        if (!this.enterable(v)) continue;
        if (k >= 4 && !(this.corner(uy * w + nx) && this.corner(ny * w + ux))) continue;
        const nd = d + (k < 4 ? step : diagonal);
        if (nd < dist[v]) {
          dist[v] = nd;
          heap.push(nd * MAX_CELLS + v);
        }
      }
    }
    if (heap.size > 0) return expanded;
    this.back = this.dist;
    this.dist = dist;
    this.running = false;
    this.finished = true;
    return expanded;
  }

  /** The neighbouring cell one step closer to a source, or -1 at a source or dead end. */
  next(i: number): number {
    const { grid, dist } = this;
    const w = grid.w;
    const x = i % w;
    const y = (i - x) / w;
    let best = -1;
    let bestDist = dist[i];
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= grid.h) continue;
      const v = ny * w + nx;
      if (dist[v] >= bestDist) continue;
      if (k >= 4 && !(this.corner(y * w + nx) && this.corner(ny * w + x))) continue;
      best = v;
      bestDist = dist[v];
    }
    return best;
  }

  private enterable(i: number): boolean {
    if (this.mask && this.mask[i] === 0) return false;
    // Zombies never route along the cordon ring; they only cross it chasing someone over it.
    if (this.rule === 'bash' && this.grid.isEdge(i)) return false;
    return !this.grid.solid(i) && (this.rule !== 'block' || this.grid.barricade[i] === 0);
  }

  // Diagonal moves may not squeeze between two blocked cells, or a 1-cell barricade line would leak.
  private corner(i: number): boolean {
    return this.rule === 'ignore' ? !this.grid.solid(i) : this.grid.open(i);
  }

  private stepCost(i: number): number {
    const bash = this.rule === 'bash' && this.grid.barricade[i] > 0 ? BASH_COST : 0;
    const seen = this.overlay && this.overlay.cells[i] ? this.overlay.cost : 0;
    return TERRAIN_COST[this.grid.terrain[i]] + bash + seen;
  }
}

/** Binary min-heap of packed (priority * MAX_CELLS + cell) keys. */
export class MinHeap {
  size = 0;
  private items = new Float64Array(4096);

  clear(): void {
    this.size = 0;
  }

  push(key: number): void {
    if (this.size === this.items.length) {
      const grown = new Float64Array(this.items.length * 2);
      grown.set(this.items);
      this.items = grown;
    }
    const a = this.items;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p] <= key) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = key;
  }

  pop(): number {
    const a = this.items;
    const top = a[0];
    const last = a[--this.size];
    const n = this.size;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && a[c + 1] < a[c]) c++;
      if (a[c] >= last) break;
      a[i] = a[c];
      i = c;
    }
    a[i] = last;
    return top;
  }
}
