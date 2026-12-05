import { CELL } from '../map/grid.ts';
import { infect, isHealthy } from './civilians.ts';
import { zombieAttackFactor, zombieSpeedFactor } from './clock.ts';
import { CAMPAIGN, ZOMBIE } from './config.ts';
import { UNREACHED } from './flowfield.ts';
import { damageHome, occupiedHomeAt } from './homes.ts';
import { clearLine, distance, moveToward, wander } from './movement.ts';
import { recordBreach } from './panic.ts';
import { damageShelter, isOccupied } from './shelters.ts';
import { damageSquad } from './squads.ts';
import { activeSirens, damageStructure } from './structures.ts';
import { damageVehicle } from './vehicles.ts';
import { routeFrom } from './setpieces.ts';
import type { World, Zombie } from './world.ts';

export function updateZombies(w: World, dt: number): void {
  const known = w.knownCells;
  const joining = new Joining(w);
  for (const z of w.zombies) {
    if (z.dead) continue;
    // Nothing moves in an unexplored district, except the dead marching in from it.
    if (!z.march && known.length > 0 && !known[w.grid.cellAt(z.x, z.y)]) continue;
    if (!z.march && !z.marchDone) joining.join(z);
    const ox = z.x;
    const oy = z.y;
    act(w, z, dt);
    z.vx = (z.x - ox) / dt;
    z.vy = (z.y - oy) / dt;
  }
}

function act(w: World, z: Zombie, dt: number): void {
  const { grid } = w;
  z.cooldown -= dt;
  if (z.march && reachedEnd(w, z)) {
    leak(w, z);
    return;
  }
  const speed = z.speed * zombieSpeedFactor(w);
  const cell = grid.cellAt(z.x, z.y);
  if (cell < 0 || grid.isEdge(cell)) {
    z.dead = true;
    recordBreach(w, 'A zombie crossed the quarantine line', z);
    return;
  }

  const prey = w.civHash.nearest(
    z.x,
    z.y,
    ZOMBIE.lungeRange,
    (c) => !c.dead && isHealthy(c) && clearLine(grid, z.x, z.y, c.x, c.y, true),
  );
  if (prey) {
    if (distance(prey, z) <= ZOMBIE.biteRange) {
      if (ready(w, z)) infect(w, prey);
    } else {
      moveToward(w, z, prey.x, prey.y, speed * dt, cell);
    }
    return;
  }

  const squad = w.squads.find(
    (s) => !s.dead && !s.inside && distance(s, z) <= ZOMBIE.lungeRange && clearLine(grid, z.x, z.y, s.x, s.y, true),
  );
  if (squad) {
    if (distance(squad, z) <= ZOMBIE.biteRange + 0.5) {
      if (ready(w, z)) damageSquad(w, squad);
    } else {
      moveToward(w, z, squad.x, squad.y, speed * dt, cell);
    }
    return;
  }

  const target = nearestTarget(w, z);
  if (target) {
    if (distance(target.at, z) <= ZOMBIE.biteRange + 1) {
      if (ready(w, z)) target.hit();
    } else {
      moveToward(w, z, target.at.x, target.at.y, speed * dt, cell);
    }
    return;
  }

  const shelterId = w.doorOf[cell];
  if (shelterId >= 0 && isOccupied(w.shelters[shelterId])) {
    if (ready(w, z)) damageShelter(w, w.shelters[shelterId], 1);
    return;
  }
  const home = occupiedHomeAt(w, cell);
  if (home) {
    if (ready(w, z)) damageHome(w, home);
    return;
  }

  // A siren drowns out everything else within earshot.
  const toSiren = w.sirenField.ready && w.sirenField.dist[cell] !== UNREACHED && activeSirens(w).length > 0 ? w.sirenField.next(cell) : -1;
  if (toSiren >= 0) {
    advance(w, z, toSiren, speed * dt, cell);
    return;
  }

  if (z.march && march(w, z, speed * dt, cell)) return;

  const hunting = w.zombieField.dist[cell] === UNREACHED ? -1 : w.zombieField.next(cell);
  if (hunting >= 0) {
    advance(w, z, hunting, speed * dt, cell);
    return;
  }
  // Nothing in sight: roam the lure map (by night, or as a pack), otherwise loiter.
  const lured = w.lureField.ready && w.lureField.dist[cell] !== UNREACHED ? w.lureField.next(cell) : -1;
  if (lured >= 0 && (w.dark > 0.3 || w.mutations.includes('pack'))) {
    advance(w, z, lured, speed * ROAM_PACE * dt, cell);
    return;
  }
  if (w.zombies.length < ZOMBIE.hordePressureAt && nearCordon(w, z)) z.heading = Math.atan2(zoneCentreY(w) - z.y, zoneCentreX(w) - z.x);
  wander(w, z, speed * (w.dark > 0.3 ? 0.5 : DAY_LOITER) * dt, cell);
}

/** Seconds without getting further along its route before a zombie is stepped back onto it. */
const MARCH_STUCK_S = 4;

function reachedEnd(w: World, z: Zombie): boolean {
  const route = z.march as number[];
  const end = route[route.length - 1];
  return Math.hypot(w.grid.centreX(end) - z.x, w.grid.centreY(end) - z.y) < MARCH_REACHED_M;
}

/** One of the dead walked its route to the end: it gets into the command post, which loses a life. */
function leak(w: World, z: Zombie): void {
  z.dead = true;
  w.hqLives = Math.max(0, w.hqLives - (z.boss ? CAMPAIGN.bossLeak : 1));
  w.say('shelter-attacked', 'danger', `The dead reached the command post: ${w.hqLives} lives left`, w.hq);
}

/** How far a new zombie looks for a route already being marched before walking one of its own. */
const JOIN_M = 30;

/**
 * Every one of the dead in a district you know walks to the command post: ones that turn beside a
 * marching route fall in with it, the rest take the cheapest way there.
 */
class Joining {
  private readonly w: World;
  private routes: { route: number[]; at: number }[] | null = null;
  private readonly fresh = new Map<number, number[]>();

  constructor(w: World) {
    this.w = w;
  }

  join(z: Zombie): void {
    const w = this.w;
    const cell = w.grid.cellAt(z.x, z.y);
    if (cell < 0) return;
    let best: { route: number[]; at: number } | null = null;
    let bestD = JOIN_M;
    for (const r of this.marching()) {
      for (let k = r.at; k < r.route.length; k++) {
        const d = Math.hypot(w.grid.centreX(r.route[k]) - z.x, w.grid.centreY(r.route[k]) - z.y);
        if (d < bestD) {
          bestD = d;
          best = { route: r.route, at: k };
        }
      }
    }
    if (best) {
      z.march = best.route;
      z.marchAt = best.at;
      return;
    }
    let own = this.fresh.get(cell);
    if (!own) {
      own = routeFrom(w, cell);
      this.fresh.set(cell, own);
    }
    if (own.length > 1) {
      z.march = own;
      z.marchAt = 0;
    } else {
      z.marchDone = true;
    }
  }

  private marching(): { route: number[]; at: number }[] {
    if (this.routes) return this.routes;
    const seen = new Map<number[], number>();
    for (const z of this.w.zombies) if (!z.dead && z.march) seen.set(z.march, Math.min(seen.get(z.march) ?? Infinity, z.marchAt ?? 0));
    this.routes = [...seen].map(([route, at]) => ({ route, at }));
    return this.routes;
  }
}

/** Crews, vehicles and structures in lunging range, nearest first; they get attacked like squads. */
function nearestTarget(w: World, z: Zombie): { at: { x: number; y: number }; hit: () => void } | null {
  let best: { at: { x: number; y: number }; hit: () => void } | null = null;
  let bestD: number = ZOMBIE.lungeRange;
  const consider = (at: { x: number; y: number }, hit: () => void) => {
    const d = distance(at, z);
    if (d < bestD && clearLine(w.grid, z.x, z.y, at.x, at.y, true)) {
      best = { at, hit };
      bestD = d;
    }
  };
  for (const v of w.vehicles) if (!v.dead) consider(v, () => damageVehicle(w, v));
  for (const s of w.structures) if (!s.dead) consider(s, () => damageStructure(w, s));
  return best;
}

const ROAM_PACE = 0.7;
const MARCH_REACHED_M = 2.5;
const MARCH_LOST_M = 8;
/** How far off its route a marching group turns aside for an occupied door, in cells. */
const MARCH_REACH_CELLS = 2;

/** The command post is where a route ends, not something to break into on the way. */
function isHqDoor(w: World, cell: number): boolean {
  const hq = w.hqBuilding;
  if (!hq) return false;
  return hq.kind === 'shelter' ? w.doorOf[cell] === hq.id : w.homeDoorOf[cell] === hq.id;
}

function occupiedDoorNear(w: World, cell: number): number {
  const { grid } = w;
  const cx = cell % grid.w;
  const cy = Math.floor(cell / grid.w);
  let best = -1;
  let bestD = Infinity;
  for (let dy = -MARCH_REACH_CELLS; dy <= MARCH_REACH_CELLS; dy++) {
    for (let dx = -MARCH_REACH_CELLS; dx <= MARCH_REACH_CELLS; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      const c = y * grid.w + x;
      if (w.knownCells.length > 0 && !w.knownCells[c]) continue;
      const shelter = w.doorOf[c];
      if (isHqDoor(w, c)) continue;
      const occupied = (shelter >= 0 && isOccupied(w.shelters[shelter])) || !!occupiedHomeAt(w, c);
      const d = dx * dx + dy * dy;
      if (occupied && d < bestD) {
        best = c;
        bestD = d;
      }
    }
  }
  return best;
}

/** The occupied buildings in districts you know that a march along this route would stop to break into. */
export function routeTargets(w: World, route: readonly number[]): { homes: Set<number>; shelters: Set<number> } {
  const homes = new Set<number>();
  const shelters = new Set<number>();
  const { grid } = w;
  const seen = new Set<number>();
  for (const cell of route) {
    const cx = cell % grid.w;
    const cy = Math.floor(cell / grid.w);
    for (let dy = -MARCH_REACH_CELLS; dy <= MARCH_REACH_CELLS; dy++) {
      for (let dx = -MARCH_REACH_CELLS; dx <= MARCH_REACH_CELLS; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
        const c = y * grid.w + x;
        if (seen.has(c)) continue;
        seen.add(c);
        if (w.knownCells.length > 0 && !w.knownCells[c]) continue;
        if (isHqDoor(w, c)) continue;
        const shelter = w.doorOf[c];
        if (shelter >= 0 && isOccupied(w.shelters[shelter])) shelters.add(shelter);
        const home = occupiedHomeAt(w, c);
        if (home) homes.add(home.id);
      }
    }
  }
  return { homes, shelters };
}

/** A wave walks its route; once it reaches the end (or the route is gone) it hunts like any other. */
function march(w: World, z: Zombie, step: number, cell: number): boolean {
  const route = z.march as number[];
  let at = z.marchAt ?? 0;
  while (at < route.length && Math.hypot(w.grid.centreX(route[at]) - z.x, w.grid.centreY(route[at]) - z.y) < MARCH_REACHED_M) at++;
  // Shoved off the route in a crowd: rejoin it at the nearest point ahead.
  if (at < route.length && Math.hypot(w.grid.centreX(route[at]) - z.x, w.grid.centreY(route[at]) - z.y) > MARCH_LOST_M) {
    let best = at;
    let bestD = Infinity;
    for (let k = Math.max(0, at - 5); k < Math.min(route.length, at + 40); k++) {
      const d = Math.hypot(w.grid.centreX(route[k]) - z.x, w.grid.centreY(route[k]) - z.y);
      if (d < bestD) {
        bestD = d;
        best = k;
      }
    }
    at = best;
  }
  if (at > (z.marchAt ?? 0) || z.marchSince === undefined) z.marchSince = w.t;
  z.marchAt = at;
  if (at >= route.length) {
    z.march = undefined;
    z.marchDone = true;
    return false;
  }
  // Anyone sheltering beside the route is broken in on first; empty buildings are passed by. The
  // route cell decides it, not where the crowd has pushed this one, so it matches what is marked.
  const door = occupiedDoorNear(w, route[at]);
  if (door >= 0 && door !== cell) {
    z.marchSince = w.t;
    advance(w, z, door, step, cell);
    return true;
  }
  // Caught on a tree or a corner: step onto the route and carry on.
  if (w.t - z.marchSince > MARCH_STUCK_S) {
    z.x = w.grid.centreX(route[at]);
    z.y = w.grid.centreY(route[at]);
    z.marchSince = w.t;
    return true;
  }
  advance(w, z, route[at], step, cell);
  return true;
}
const DAY_LOITER = 0.2;

function advance(w: World, z: Zombie, next: number, step: number, cell: number): void {
  const { grid } = w;
  if (grid.barricade[next] > 0) {
    if (ready(w, z)) damageBarricade(w, next);
    return;
  }
  moveToward(w, z, grid.centreX(next) + z.jx, grid.centreY(next) + z.jy, step, cell);
}

const zoneCentreX = (w: World) => ((w.grid.zone.x0 + w.grid.zone.x1) / 2) * CELL;
const zoneCentreY = (w: World) => ((w.grid.zone.y0 + w.grid.zone.y1) / 2) * CELL;

function nearCordon(w: World, z: Zombie): boolean {
  const r = w.grid.zone;
  const d = Math.min(z.x - r.x0 * CELL, r.x1 * CELL - z.x, z.y - r.y0 * CELL, r.y1 * CELL - z.y);
  return d < ZOMBIE.wanderEdgeMetres;
}

function ready(w: World, z: Zombie): boolean {
  if (z.cooldown > 0) return false;
  z.cooldown = ZOMBIE.attackCooldown * zombieAttackFactor(w);
  return true;
}

function damageBarricade(w: World, i: number): void {
  const at = { x: w.grid.centreX(i), y: w.grid.centreY(i) };
  w.grid.barricade[i]--;
  w.barricadeVersion++;
  w.bashes.push({ ...at, t: w.t });
  if (w.grid.barricade[i] === 0) {
    w.barricadesChanged();
    w.say('barricade-broken', 'warn', `A barricade was broken ${w.places.describe(at.x, at.y)}`, at);
  }
}
