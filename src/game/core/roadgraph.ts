import type { MapData, RoadKind } from '../../map/types.ts';
import { MinHeap } from './flowfield.ts';
import type { Point } from './types.ts';

/** Roads vehicles drive on, and how much quicker each kind is than a side street. */
const DRIVABLE: Partial<Record<RoadKind, number>> = { major: 0.75, minor: 0.9, local: 1 };
const BUCKET_M = 50;
const SEARCH_BUCKETS = 3;
/** Traffic keeps left: this far from the road's centre line. */
export const LANE_M = 1.6;

/**
 * The drivable streets as a graph of their real centre lines, joined where OpenStreetMap ways share
 * a point: vehicles route on it so they follow the road rather than a grid of cells.
 */
export class RoadGraph {
  readonly pts: Point[] = [];
  private readonly next: { to: number; cost: number }[][] = [];
  private readonly buckets = new Map<string, number[]>();

  constructor(map: MapData) {
    const index = new Map<string, number>();
    const node = (x: number, y: number) => {
      const key = `${x.toFixed(1)},${y.toFixed(1)}`;
      let i = index.get(key);
      if (i === undefined) {
        i = this.pts.length;
        index.set(key, i);
        this.pts.push({ x, y });
        this.next.push([]);
        const b = bucketKey(x, y);
        const list = this.buckets.get(b);
        if (list) list.push(i);
        else this.buckets.set(b, [i]);
      }
      return i;
    };
    for (const r of map.roads) {
      const speed = DRIVABLE[r.kind];
      if (speed === undefined) continue;
      for (let k = 1; k < r.pts.length; k++) {
        const a = node(r.pts[k - 1][0], r.pts[k - 1][1]);
        const b = node(r.pts[k][0], r.pts[k][1]);
        if (a === b) continue;
        const cost = Math.hypot(this.pts[a].x - this.pts[b].x, this.pts[a].y - this.pts[b].y) * speed;
        this.next[a].push({ to: b, cost });
        this.next[b].push({ to: a, cost });
      }
    }
  }

  /** The road point nearest to `p`, within a few hundred metres, or -1. */
  nearest(p: Point, accept: (i: number) => boolean = () => true): number {
    const bx = Math.floor(p.x / BUCKET_M);
    const by = Math.floor(p.y / BUCKET_M);
    let best = -1;
    let bestD = Infinity;
    for (let dy = -SEARCH_BUCKETS; dy <= SEARCH_BUCKETS; dy++) {
      for (let dx = -SEARCH_BUCKETS; dx <= SEARCH_BUCKETS; dx++) {
        for (const i of this.buckets.get(`${bx + dx},${by + dy}`) ?? []) {
          const d = Math.hypot(this.pts[i].x - p.x, this.pts[i].y - p.y);
          if (d < bestD && accept(i)) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  /** The quickest way by road between the road points nearest two places, along the centre lines; null if none joins them. */
  route(from: Point, to: Point): Point[] | null {
    const a = this.nearest(from);
    const b = this.nearest(to);
    return a < 0 || b < 0 ? null : this.between(a, b);
  }

  between(a: number, b: number): Point[] | null {
    if (a === b) return [this.pts[a]];
    const goal = this.pts[b];
    const g = new Map<number, number>([[a, 0]]);
    const came = new Map<number, number>();
    const heap = new MinHeap();
    // Keys pack the estimate (to a tenth of a metre) above the node index.
    const SCALE = 1 << 20;
    const h = (i: number) => Math.hypot(this.pts[i].x - goal.x, this.pts[i].y - goal.y) * Math.min(...Object.values(DRIVABLE));
    heap.push(Math.round(h(a) * 10) * SCALE + a);
    const done = new Set<number>();
    while (heap.size > 0) {
      const u = heap.pop() % SCALE;
      if (u === b) break;
      if (done.has(u)) continue;
      done.add(u);
      const gu = g.get(u) as number;
      for (const e of this.next[u]) {
        const ng = gu + e.cost;
        if (ng >= (g.get(e.to) ?? Infinity)) continue;
        g.set(e.to, ng);
        came.set(e.to, u);
        heap.push(Math.round((ng + h(e.to)) * 10) * SCALE + e.to);
      }
    }
    if (!came.has(b)) return null;
    const out: Point[] = [];
    for (let i: number | undefined = b; i !== undefined; i = came.get(i)) out.push(this.pts[i]);
    return out.reverse();
  }
}

const bucketKey = (x: number, y: number) => `${Math.floor(x / BUCKET_M)},${Math.floor(y / BUCKET_M)}`;

/** A route moved over to the left-hand lane: each point shifted left of the way it is travelled. */
export function keepLeft(route: Point[], offset = LANE_M): Point[] {
  if (route.length < 2) return route;
  return route.map((p, k) => {
    const a = route[Math.max(0, k - 1)];
    const b = route[Math.min(route.length - 1, k + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Left of travel, with x east and y south.
    return { x: p.x + ((b.y - a.y) / len) * offset, y: p.y - ((b.x - a.x) / len) * offset };
  });
}
