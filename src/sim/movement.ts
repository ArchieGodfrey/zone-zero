import { CELL, type Grid } from '../map/grid.ts';
import type { Body, Point, World } from './world.ts';

export function moveToward(w: World, p: Point, tx: number, ty: number, dist: number, cell: number, climb = false): void {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return;
  const s = Math.min(dist, len);
  tryMove(w.grid, p, p.x + (dx / len) * s, p.y + (dy / len) * s, cell, climb);
}

export function wander(w: World, b: Body, dist: number, cell: number): void {
  b.heading += w.rng.range(-0.6, 0.6);
  const moved = tryMove(w.grid, b, b.x + Math.cos(b.heading) * dist, b.y + Math.sin(b.heading) * dist, cell, false);
  if (!moved) b.heading = w.rng.next() * Math.PI * 2;
}

/** Moves if the target spot is walkable, else slides along whichever axis is. */
export function tryMove(grid: Grid, p: Point, nx: number, ny: number, cell: number, climb: boolean): boolean {
  if (passable(grid, nx, ny, cell, climb)) {
    p.x = nx;
    p.y = ny;
    return true;
  }
  if (passable(grid, nx, p.y, cell, climb)) {
    p.x = nx;
    return true;
  }
  if (passable(grid, p.x, ny, cell, climb)) {
    p.y = ny;
    return true;
  }
  return false;
}

// An agent caught inside a newly placed barricade may still move within its own cell to get out.
function passable(grid: Grid, x: number, y: number, fromCell: number, climb: boolean): boolean {
  const i = grid.cellAt(x, y);
  return i >= 0 && (i === fromCell || (climb ? !grid.solid(i) : grid.open(i)));
}

export function clearLine(grid: Grid, x0: number, y0: number, x1: number, y1: number, barricadesBlock: boolean): boolean {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (CELL / 2));
  for (let k = 1; k < steps; k++) {
    const i = grid.cellAt(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps);
    if (i < 0 || grid.solid(i) || (barricadesBlock && grid.barricade[i] > 0)) return false;
  }
  return true;
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export interface Walker extends Point {
  path: number[] | null;
  pathIndex: number;
}

const ARRIVE_M = 0.9;

/** Steps along a planned path; returns true once the end is reached. */
export function walkPath(w: World, u: Walker, step: number, cell: number, climb: boolean): boolean {
  const { grid } = w;
  if (!u.path || u.pathIndex >= u.path.length) {
    u.path = null;
    return true;
  }
  const next = u.path[u.pathIndex];
  const tx = grid.centreX(next);
  const ty = grid.centreY(next);
  if (Math.hypot(tx - u.x, ty - u.y) < ARRIVE_M) u.pathIndex++;
  moveToward(w, u, tx, ty, step, cell, climb);
  return false;
}
