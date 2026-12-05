import type { Feature } from '../../core/feature.ts';
import { clearLine, distance, walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { damageZombie } from '../zombies/api.ts';
import type { Zombie } from '../zombies/types.ts';
import { SQUADS } from './config.ts';
import type { Squad } from './types.ts';

/** Squads shoot the nearest zombie they can see; otherwise they hunt their district, or hold their post. */
export const squads: Feature = {
  name: 'squads',
  init(w) {
    w.squads = { list: [], shots: [] };
  },
  tick(w, dt) {
    const st = w.squads;
    st.list = st.list.filter((s) => !s.dead);
    st.shots = st.shots.filter((s) => w.t - s.t < SQUADS.shotSeconds);
    for (const s of st.list) {
      s.cooldown -= dt;
      if (s.transit) {
        drive(w, s, dt);
        continue;
      }
      const target = w.zombies.hash.nearest(s.x, s.y, SQUADS.range, (z) => !z.dead && clearLine(w.grid, s.x, s.y, z.x, z.y));
      if (target) {
        s.heading = Math.atan2(target.y - s.y, target.x - s.x);
        if (s.cooldown <= 0) fire(w, s, target);
        continue;
      }
      const goal = s.hunt !== null ? quarry(w, s.hunt, s) : null;
      if (goal) go(w, s, goal, true);
      else if (distance(s, s.post) > 2) go(w, s, s.post, false);
      walkPath(w.grid, s, SQUADS.speed * dt);
    }
  },
};

/** Driving to its post, or into the district it hunts: fast, and it fights only once it is there. */
function drive(w: World, s: Squad, dt: number): void {
  const cell = w.grid.cellAt(s.x, s.y);
  const arrived = s.hunt !== null ? cell >= 0 && w.city.districtOf[cell] === s.hunt && distance(s, w.city.districts[s.hunt]) < 60 : distance(s, s.post) < 3;
  if (arrived) {
    s.transit = false;
    s.path = null;
    return;
  }
  const goal = s.hunt !== null ? w.city.districts[s.hunt] : s.post;
  if (!s.path) {
    const to = w.grid.nearestOpen(w.grid.cellAt(goal.x, goal.y), 8);
    s.path = to >= 0 ? findPath(w.grid, cell, to) : null;
    s.pathAt = 0;
    if (!s.path) {
      s.transit = false;
      return;
    }
  }
  const x = s.x;
  const y = s.y;
  if (walkPath(w.grid, s, SQUADS.transitSpeed * dt)) s.transit = false;
  if (s.x !== x || s.y !== y) s.heading = Math.atan2(s.y - y, s.x - x);
}

function fire(w: World, s: Squad, z: Zombie): void {
  s.cooldown = SQUADS.fireSeconds;
  w.squads.shots.push({ x0: s.x, y0: s.y, x1: z.x, y1: z.y, t: w.t });
  if (w.rng.next() < SQUADS.accuracy) damageZombie(w, z, 1);
}

/** The nearest zombie in a district, for a squad hunting it. */
function quarry(w: World, district: number, from: Point): Zombie | undefined {
  let best: Zombie | undefined;
  let bestD = Infinity;
  for (const z of w.zombies.list) {
    if (z.dead) continue;
    const cell = w.grid.cellAt(z.x, z.y);
    if (cell < 0 || w.city.districtOf[cell] !== district) continue;
    const d = distance(z, from);
    if (d < bestD) {
      bestD = d;
      best = z;
    }
  }
  return best;
}

function go(w: World, s: Squad, to: Point, hunting: boolean): void {
  // A post is planned for once; a moving quarry every so often.
  if (s.path && (!hunting || w.t - s.plannedAt < SQUADS.replanSeconds)) return;
  const goal = w.grid.nearestOpen(w.grid.cellAt(to.x, to.y), 6);
  s.path = goal >= 0 ? findPath(w.grid, w.grid.cellAt(s.x, s.y), goal) : null;
  s.pathAt = 0;
  s.plannedAt = w.t;
}

/** Sends squads to hold a spot, giving up any district they were hunting. */
export function moveSquads(w: World, ids: number[], to: Point): number {
  let moved = 0;
  for (const s of w.squads.list) {
    if (!ids.includes(s.id) || s.dead) continue;
    s.post = { ...to };
    s.hunt = null;
    s.path = null;
    s.transit = true;
    moved++;
  }
  return moved;
}

/** Turns squads into a district's response team: they hunt the dead anywhere inside it. */
export function huntWith(w: World, ids: number[], district: number): number {
  let n = 0;
  for (const s of w.squads.list) {
    if (!ids.includes(s.id) || s.dead) continue;
    s.hunt = district;
    s.path = null;
    s.transit = true;
    n++;
  }
  return n;
}
