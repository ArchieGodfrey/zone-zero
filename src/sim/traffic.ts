import { ROAD } from '../map/grid.ts';
import { TRAFFIC } from './config.ts';
import { findDrivePath } from './pathfind.ts';
import type { World } from './world.ts';

/** A private car going about its day: scenery that thins out as the city takes fright. */
export interface TrafficCar {
  id: number;
  x: number;
  y: number;
  heading: number;
  path: number[] | null;
  pathIndex: number;
  /** Heading out of the city; gone once it reaches the edge. */
  leaving: boolean;
  /** Which body colour, for drawing. */
  paint: number;
  dead: boolean;
}

function roadCell(w: World): number {
  const { grid } = w;
  for (let tries = 0; tries < 60; tries++) {
    const cell = Math.floor(w.rng.next() * grid.w * grid.h);
    if (grid.terrain[cell] === ROAD && grid.open(cell) && grid.inZone(cell) && !grid.isEdge(cell)) return cell;
  }
  return -1;
}

export function spawnTraffic(w: World, n: number): void {
  for (let i = 0; i < n; i++) {
    const cell = roadCell(w);
    if (cell < 0) continue;
    w.traffic.push({ id: w.newId(), x: w.grid.centreX(cell), y: w.grid.centreY(cell), heading: 0, path: null, pathIndex: 0, leaving: false, paint: Math.floor(w.rng.next() * TRAFFIC.paints), dead: false });
  }
}

/** Drives each car to somewhere new; frightened drivers (or anyone, once the day is out) leave the city. */
export function updateTraffic(w: World, dt: number): void {
  for (const c of w.traffic) {
    if (c.dead) continue;
    const scared = !!w.zombieHash.nearest(c.x, c.y, TRAFFIC.fleeRadius, (z) => !z.dead);
    if (scared && !c.leaving) leave(w, c);
    if (!c.path || c.pathIndex >= c.path.length) {
      if (c.leaving) {
        c.dead = true;
        continue;
      }
      const goHome = w.panic > TRAFFIC.leaveAbovePanic || w.stage > 0 || w.rng.next() < TRAFFIC.leaveChance;
      if (goHome) leave(w, c);
      else route(w, c, roadCell(w));
      if (!c.path) c.dead = true;
      continue;
    }
    drive(w, c, TRAFFIC.speed * dt);
  }
  w.traffic = w.traffic.filter((c) => !c.dead);
}

function route(w: World, c: TrafficCar, goal: number): void {
  c.path = goal >= 0 ? findDrivePath(w.grid, w.grid.cellAt(c.x, c.y), goal) : null;
  c.pathIndex = 0;
}

/** Out through the nearest edge of the city. */
function leave(w: World, c: TrafficCar): void {
  c.leaving = true;
  let best = -1;
  let bestD = Infinity;
  for (const e of w.exitCells) {
    if (w.grid.terrain[e] !== ROAD) continue;
    const d = Math.hypot(w.grid.centreX(e) - c.x, w.grid.centreY(e) - c.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  route(w, c, best);
}

function drive(w: World, c: TrafficCar, step: number): void {
  const path = c.path as number[];
  while (step > 0 && c.pathIndex < path.length) {
    const tx = w.grid.centreX(path[c.pathIndex]);
    const ty = w.grid.centreY(path[c.pathIndex]);
    const d = Math.hypot(tx - c.x, ty - c.y);
    if (d <= step) {
      c.x = tx;
      c.y = ty;
      c.pathIndex++;
      step -= d;
      continue;
    }
    c.heading = Math.atan2(ty - c.y, tx - c.x);
    c.x += ((tx - c.x) / d) * step;
    c.y += ((ty - c.y) / d) * step;
    step = 0;
  }
}
