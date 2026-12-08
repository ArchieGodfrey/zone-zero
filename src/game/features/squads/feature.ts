import type { Feature } from '../../core/feature.ts';
import { clearLine, distance, followRoute, walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { damageZombie } from '../zombies/api.ts';
import { makeNoise } from '../noise/api.ts';
import type { Zombie } from '../zombies/types.ts';
import { MEASURES } from '../measures/config.ts';
import { clearHome, spendFunds } from '../measures/api.ts';
import { driveTo } from '../transport/api.ts';
import { admit, collect } from '../wards/api.ts';
import { WARDS } from '../wards/config.ts';
import { ARMY, SQUADS } from './config.ts';
import { fullHp, isUnlocked, tierOf, tierOpen, unlockCost } from './queries.ts';
import type { Behaviour, Squad, UnlockId } from './types.ts';

/** Squads shoot the nearest zombie they can see; otherwise they hunt their district, or hold their post. */
export const squads: Feature = {
  name: 'squads',
  init(w) {
    w.squads = { list: [], shots: [], unlocked: [], lost: 0, recovering: [] };
  },
  tick(w, dt) {
    const st = w.squads;
    st.list = st.list.filter((s) => !s.dead);
    st.recovering = st.recovering.filter((until) => w.t < until);
    st.shots = st.shots.filter((s) => w.t - s.t < SQUADS.shotSeconds);
    for (const s of st.list) {
      s.cooldown -= dt;
      if (s.transit) {
        travel(w, s, dt);
        // Walked where it was sent: it patrols the district it is in again.
        if (!s.transit && s.walk) {
          s.walk = false;
          setBehaviour(w, s.id, 'hunt');
          continue;
        }
        if (!s.transit && s.clear !== null) {
          clearHome(w, w.city.homes[s.clear]);
          s.clear = null;
        } else if (!s.transit && s.collect !== null) collect(w, s);
        else if (!s.transit && s.ward !== null) admit(w, s);
        continue;
      }
      if (s.siren) makeNoise(w, 'siren', s.x, s.y, s.id);
      const target = w.zombies.hash.nearest(s.x, s.y, SQUADS.range, (z) => !z.dead && clearLine(w.grid, s.x, s.y, z.x, z.y));
      if (target) {
        s.heading = Math.atan2(target.y - s.y, target.x - s.x);
        if (s.cooldown <= 0) fire(w, s, target);
        continue;
      }
      // Out of its vehicle with a district to patrol: back to the vehicle first.
      if (s.parked && s.hunt !== null) {
        if (fetchVehicle(w, s, dt)) continue;
      }
      const prey = s.hunt !== null ? quarry(w, s.hunt, s) : undefined;
      const goal = prey ?? (s.hunt !== null ? roam(w, s, s.hunt) : null);
      if (mounted(s) && s.team === 'heli') {
        fly(s, goal ?? s.post, SQUADS.patrolSpeed.heli * dt);
        continue;
      }
      if (goal) go(w, s, goal, prey !== undefined);
      // Nowhere to be reached there: another spot next time.
      if (!prey && goal && !s.path) s.roam = null;
      else if (distance(s, s.post) > 2) go(w, s, s.post, false);
      const x = s.x;
      const y = s.y;
      walkPath(w.grid, s, (mounted(s) ? SQUADS.patrolSpeed.car : SQUADS.speed) * dt);
      if (s.x !== x || s.y !== y) s.heading = Math.atan2(s.y - y, s.x - x);
    }
  },
};

/**
 * On its way to its post, or into the district it hunts, at its team's speed: on foot or by car
 * along the streets, by helicopter straight over the rooftops. It fights only once it is there.
 */
function travel(w: World, s: Squad, dt: number): void {
  if (s.parked && !s.walk && fetchVehicle(w, s, dt)) return;
  const cell = w.grid.cellAt(s.x, s.y);
  const goal = s.hunt !== null ? w.city.districts[s.hunt] : s.post;
  const arrived = s.hunt !== null ? cell >= 0 && w.city.districtOf[cell] === s.hunt && distance(s, goal) < 60 : distance(s, goal) < 3;
  if (arrived) {
    s.transit = false;
    s.path = null;
    // Stood down: back at the command post, it leaves the field.
    if (s.returning) standDown(w, s);
    return;
  }
  const lights = s.collect !== null || s.ward !== null;
  const onFoot = s.team === 'foot' || s.parked !== null;
  const step = (onFoot ? SQUADS.speed : lights ? WARDS.driveSpeed : MEASURES.teams[s.team].speed * (s.team === 'car' && isUnlocked(w, 'rapid') ? ARMY.rapidSpeed : 1)) * dt;
  const x = s.x;
  const y = s.y;
  if (s.team === 'heli' && !onFoot) {
    if (fly(s, goal, step)) s.transit = false;
    return;
  } else if (s.team === 'car' && !onFoot && (s.route || (s.route = driveTo(w, s, goal)))) {
    if (followRoute(s, step)) {
      s.transit = false;
      s.route = null;
      s.at = 1;
      if (s.returning) standDown(w, s);
    }
    return;
  } else {
    if (!s.path) {
      const to = w.grid.nearestOpen(w.grid.cellAt(goal.x, goal.y), 8);
      s.path = to >= 0 ? findPath(w.grid, cell, to) : null;
      s.pathAt = 0;
      if (!s.path) {
        s.transit = false;
        return;
      }
    }
    if (walkPath(w.grid, s, step)) s.transit = false;
  }
  if (s.x !== x || s.y !== y) s.heading = Math.atan2(s.y - y, s.x - x);
}

/** Back at the command post: it leaves the field, resting there first if it is hurt. */
function standDown(w: World, s: Squad): void {
  s.dead = true;
  const lost = fullHp(w) - s.hp;
  if (lost > 0.01) w.squads.recovering.push(w.t + lost * SQUADS.healSecondsPerHp);
}

/** In its car or helicopter, rather than out of it on foot. */
export const mounted = (s: Squad): boolean => s.team !== 'foot' && s.parked === null;

/** Straight over the rooftops; true once there. */
function fly(s: Squad, goal: Point, step: number): boolean {
  const d = distance(s, goal);
  if (d < 0.5) return true;
  s.x += ((goal.x - s.x) / d) * Math.min(step, d);
  s.y += ((goal.y - s.y) / d) * Math.min(step, d);
  s.heading = Math.atan2(goal.y - s.y, goal.x - s.x);
  return d <= step;
}

/** Walks back to its parked vehicle and climbs in; true while still on the way. */
function fetchVehicle(w: World, s: Squad, dt: number): boolean {
  const v = s.parked;
  if (!v) return false;
  if (distance(s, v) < 3) {
    Object.assign(s, { x: v.x, y: v.y, heading: v.heading, parked: null, path: null, route: null, at: 1 });
    return false;
  }
  go(w, s, v, false);
  if (walkPath(w.grid, s, SQUADS.speed * dt) && distance(s, v) >= 3) {
    // No way back on foot: the vehicle is fetched for it.
    s.x = v.x;
    s.y = v.y;
  }
  return true;
}

/** Leaves its vehicle where it stands, a helicopter set down on the nearest open street first. */
function dismount(w: World, s: Squad): void {
  if (s.team === 'foot' || s.parked) return;
  const land = w.grid.nearestOpen(w.grid.cellAt(s.x, s.y), 10);
  if (land >= 0) {
    s.x = w.grid.centreX(land);
    s.y = w.grid.centreY(land);
  }
  s.parked = { x: s.x, y: s.y, heading: s.heading };
  s.route = null;
  s.at = 1;
}

/** Somewhere in its district to make for on patrol while there are no dead to hunt. */
function roam(w: World, s: Squad, district: number): Point | null {
  if (s.roam && distance(s, s.roam) > 8) return s.roam;
  const homes = w.city.homes.filter((h) => h.district === district);
  if (homes.length === 0) return null;
  const h = homes[Math.floor(w.rng.next() * homes.length)];
  const cell = w.grid.nearestOpen(h.doors[0], 6);
  s.roam = cell >= 0 ? { x: w.grid.centreX(cell), y: w.grid.centreY(cell) } : { x: h.x, y: h.y };
  s.path = null;
  return s.roam;
}

function fire(w: World, s: Squad, z: Zombie): void {
  s.cooldown = SQUADS.fireSeconds;
  w.squads.shots.push({ x0: s.x, y0: s.y, x1: z.x, y1: z.y, t: w.t });
  makeNoise(w, 'gunfire', s.x, s.y, s.id);
  if (w.rng.next() < (isUnlocked(w, 'marksmen') ? ARMY.marksmanAccuracy : SQUADS.accuracy)) damageZombie(w, z, 1);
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

/** Buys an unlock with funds. */
export function unlock(w: World, id: UnlockId): boolean {
  const cost = unlockCost(w, id);
  if (cost === null || !tierOpen(w, tierOf(id))) return false;
  if (!spendFunds(w, cost, ARMY.unlocks[id].name)) return false;
  w.squads.unlocked.push(id);
  w.note('squad', `${ARMY.unlocks[id].name}: ${ARMY.unlocks[id].effect.toLowerCase()}`);
  return true;
}

/** Sets what a squad does: patrol the district it is in, hold or sound a siren where it stands, or stand down. */
export function setBehaviour(w: World, id: number, mode: Behaviour): boolean {
  const s = w.squads.list.find((q) => q.id === id && !q.dead);
  if (!s) return false;
  s.path = null;
  s.route = null;
  s.at = 1;
  s.returning = false;
  s.walk = false;
  s.siren = false;
  s.roam = null;
  // Given other orders, it no longer patrols: the curfew it held ends.
  if (mode !== 'hunt') s.patrol = null;
  if (mode === 'siren') {
    dismount(w, s);
    s.siren = true;
  }
  if (mode === 'hold' || mode === 'siren') {
    s.hunt = null;
    s.post = { x: s.x, y: s.y };
    s.transit = false;
    return true;
  }
  if (mode === 'return') {
    s.hunt = null;
    s.post = { ...w.city.hq };
    s.transit = true;
    s.returning = true;
    return true;
  }
  const cell = w.grid.cellAt(s.x, s.y);
  const here = cell >= 0 ? w.city.districtOf[cell] : -1;
  s.hunt = here >= 0 ? here : s.hunt;
  s.transit = s.hunt !== null;
  return true;
}

/** Sends squads to a spot as they are, in their vehicle or on foot: once there, they patrol the district they are in. */
export function moveSquads(w: World, ids: number[], to: Point): number {
  let moved = 0;
  for (const s of w.squads.list) {
    if (!ids.includes(s.id) || s.dead) continue;
    s.walk = true;
    s.siren = false;
    s.returning = false;
    s.roam = null;
    s.patrol = null;
    s.post = { ...to };
    s.hunt = null;
    s.path = null;
    s.route = null;
    s.at = 1;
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
    if (s.patrol !== district) s.patrol = null;
    s.walk = false;
    s.siren = false;
    s.roam = null;
    s.hunt = district;
    s.path = null;
    s.route = null;
    s.at = 1;
    s.transit = true;
    n++;
  }
  return n;
}
