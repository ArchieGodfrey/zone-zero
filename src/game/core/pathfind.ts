import { MAX_CELLS, ROAD, type Grid } from '../../map/grid.ts';
import { DX, DY, MinHeap, TERRAIN_COST } from './flowfield.ts';

const MAX_EXPANDED = 400_000;
/** Enough for any walk of a few hundred metres: the longest seen takes about 16,000. */
export const SHORT_TRIP = 30_000;

/**
 * A* over walkable cells; returns the cells after `from` up to `to`, or null. People on foot climb
 * barricades; vehicles (`climb` false) have to go round them. A short trip passes a small `limit`:
 * a door that cannot be reached otherwise costs a search of everything that can.
 */
export function findPath(
  grid: Grid,
  from: number,
  to: number,
  climb = true,
  costs: readonly number[] = TERRAIN_COST,
  prefer?: Uint8Array,
  limit = MAX_EXPANDED,
): number[] | null {
  const passable = (i: number) => (climb ? !grid.solid(i) : grid.open(i));
  if (from < 0 || to < 0 || grid.solid(to)) return null;
  if (from === to) return [];
  const w = grid.w;
  const tx = to % w;
  const ty = (to - tx) / w;
  const heuristic = (i: number) => {
    const x = i % w;
    const dx = Math.abs(x - tx);
    const dy = Math.abs((i - x) / w - ty);
    return 10 * Math.max(dx, dy) + 4 * Math.min(dx, dy);
  };

  const g = new Map<number, number>([[from, 0]]);
  const came = new Map<number, number>();
  const heap = new MinHeap();
  heap.push(heuristic(from) * MAX_CELLS + from);
  let expanded = 0;

  while (heap.size > 0) {
    const key = heap.pop();
    const u = key % MAX_CELLS;
    if (u === to) return reconstruct(came, from, to);
    const gu = g.get(u) ?? Infinity;
    if ((key - u) / MAX_CELLS > gu + heuristic(u)) continue;
    if (++expanded > limit) return null;

    const ux = u % w;
    const uy = (u - ux) / w;
    for (let k = 0; k < 8; k++) {
      const nx = ux + DX[k];
      const ny = uy + DY[k];
      if (nx < 0 || ny < 0 || nx >= w || ny >= grid.h) continue;
      const v = ny * w + nx;
      if (!passable(v)) continue;
      if (k >= 4 && (!passable(uy * w + nx) || !passable(ny * w + ux))) continue;
      // Off a preferred route every step costs double, which keeps the heuristic admissible.
      const step = costs[grid.terrain[v]] * (prefer && prefer[v] === 0 ? 2 : 1);
      const ng = gu + (k < 4 ? step : Math.round(step * 1.414));
      if (ng < (g.get(v) ?? Infinity)) {
        g.set(v, ng);
        came.set(v, u);
        heap.push((ng + heuristic(v)) * MAX_CELLS + v);
      }
    }
  }
  return null;
}

/** Vehicles keep to the road: open ground and parks cost far more than tarmac. Indexed by terrain. */
const VEHICLE_COST = [60, 10, 90];

/** A road route for a vehicle, smoothed into straight runs so it drives rather than zig-zags. */
export function findDrivePath(grid: Grid, from: number, to: number, prefer?: Uint8Array): number[] | null {
  const path = findPath(grid, from, to, false, VEHICLE_COST, prefer);
  return path && smooth(grid, from, path);
}

/** Drops waypoints that a straight line from the last kept one reaches without leaving the road. */
function smooth(grid: Grid, from: number, path: number[]): number[] {
  if (path.length < 3) return path;
  const out: number[] = [];
  let anchor = from;
  for (let i = 0; i < path.length - 1; i++) {
    if (!straight(grid, anchor, path[i + 1])) {
      out.push(path[i]);
      anchor = path[i];
    }
  }
  out.push(path[path.length - 1]);
  return out;
}

/** Whether a straight drive between two cells stays on open cells, and on road wherever it started on road. */
function straight(grid: Grid, a: number, b: number): boolean {
  const w = grid.w;
  const ax = a % w;
  const ay = (a - ax) / w;
  const bx = b % w;
  const by = (b - bx) / w;
  const onRoad = grid.terrain[a] === ROAD && grid.terrain[b] === ROAD;
  const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2;
  for (let k = 1; k < steps; k++) {
    const x = Math.round(ax + ((bx - ax) * k) / steps);
    const y = Math.round(ay + ((by - ay) * k) / steps);
    const i = y * w + x;
    if (!grid.open(i) || (onRoad && grid.terrain[i] !== ROAD)) return false;
  }
  return true;
}

function reconstruct(came: Map<number, number>, from: number, to: number): number[] {
  const path: number[] = [];
  for (let c = to; c !== from; c = came.get(c) as number) path.push(c);
  return path.reverse();
}
