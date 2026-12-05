import { CELL, type Grid } from '../../map/grid.ts';
import type { Point } from './types.ts';

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Moves towards a point by up to `step` metres, sliding along walls rather than stopping at them. */
export function moveToward(grid: Grid, p: Point, tx: number, ty: number, step: number): void {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return;
  const s = Math.min(step, len);
  const nx = p.x + (dx / len) * s;
  const ny = p.y + (dy / len) * s;
  const from = grid.cellAt(p.x, p.y);
  const ok = (x: number, y: number) => {
    const i = grid.cellAt(x, y);
    // Something caught in a cell that has since closed may still move within it to get out.
    return i >= 0 && (i === from || !grid.solid(i));
  };
  if (ok(nx, ny)) {
    p.x = nx;
    p.y = ny;
  } else if (ok(nx, p.y)) p.x = nx;
  else if (ok(p.x, ny)) p.y = ny;
}

export function clearLine(grid: Grid, x0: number, y0: number, x1: number, y1: number): boolean {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (CELL / 2));
  for (let k = 1; k < steps; k++) {
    const i = grid.cellAt(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
    if (i < 0 || grid.solid(i)) return false;
  }
  return true;
}

export interface Walker extends Point {
  path: number[] | null;
  pathAt: number;
}

const ARRIVE_M = 0.9;

/** Steps along a planned path of cells; returns true once it is walked (or there is none). */
export function walkPath(grid: Grid, u: Walker, step: number): boolean {
  if (!u.path || u.pathAt >= u.path.length) {
    u.path = null;
    return true;
  }
  const next = u.path[u.pathAt];
  const tx = grid.centreX(next);
  const ty = grid.centreY(next);
  if (Math.hypot(tx - u.x, ty - u.y) < ARRIVE_M) u.pathAt++;
  moveToward(grid, u, tx, ty, step);
  return false;
}

export interface Rider extends Point {
  route: Point[] | null;
  /** The index of the route point it is heading for. */
  at: number;
  heading: number;
}

/** Drives along a route of points, exactly through each; returns true once at its end (or with none). */
export function followRoute(u: Rider, step: number): boolean {
  const route = u.route;
  if (!route) return true;
  let left = step;
  while (left > 0 && u.at < route.length) {
    const next = route[u.at];
    const d = Math.hypot(next.x - u.x, next.y - u.y);
    if (d > 1e-6) u.heading = Math.atan2(next.y - u.y, next.x - u.x);
    if (d <= left) {
      u.x = next.x;
      u.y = next.y;
      u.at++;
      left -= d;
    } else {
      u.x += ((next.x - u.x) / d) * left;
      u.y += ((next.y - u.y) / d) * left;
      left = 0;
    }
  }
  return u.at >= route.length;
}
