import type { Feature } from '../../core/feature.ts';
import { clearLine, distance, moveToward, walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import { SpatialHash } from '../../core/spatial.ts';
import type { World } from '../../core/world.ts';
import { hasRoom, headcount } from '../city/queries.ts';
import { fallSick } from '../infection/api.ts';
import { virusMod } from '../virus/queries.ts';
import { spawnZombie } from './api.ts';
import type { Building } from '../city/types.ts';
import { isCutOff, perimeterOf } from '../measures/queries.ts';
import { NOISE } from '../noise/config.ts';
import { heardFrom } from '../noise/queries.ts';
import type { Noise } from '../noise/types.ts';
import { damageSquad, squadNear } from '../squads/api.ts';
import { ZOMBIES } from './config.ts';
import type { Zombie } from './types.ts';

/**
 * The turned: they chase anyone out on the street first, then go to any noise they hear; otherwise
 * each goes for one of the occupied buildings nearest it, breaks the door down and bites everyone
 * inside, then picks another. Squads in reach get attacked instead. Quarantined and barricaded
 * district borders hold them in: a noise beyond one draws them only as far as its edge.
 */
export const zombies: Feature = {
  name: 'zombies',
  init(w) {
    w.zombies = { list: [], hash: new SpatialHash<Zombie>(6), killed: 0 };
  },
  tick(w, dt) {
    const st = w.zombies;
    if (st.list.some((z) => z.dead)) st.list = st.list.filter((z) => !z.dead);
    st.hash.clear();
    for (const z of st.list) st.hash.insert(z);
    let targets: Building[] | null = null;
    const prey = streetPeople(w);
    for (const z of st.list) {
      z.cooldown -= dt;
      const squad = squadNear(w, z, ZOMBIES.reachM);
      if (squad) {
        if (z.cooldown <= 0) {
          z.cooldown = ZOMBIES.attackSeconds;
          damageSquad(w, squad, ZOMBIES.bite);
        }
        continue;
      }
      if (chase(w, z, prey, dt)) continue;
      if (listen(w, z, dt)) continue;
      if (z.target && !occupied(z.target)) z.target = null;
      if (!z.target) {
        targets ??= occupiedBuildings(w);
        retarget(w, z, targets);
        if (!z.target) continue;
      }
      if (atDoor(w, z, z.target)) {
        if (z.cooldown <= 0) {
          z.cooldown = ZOMBIES.attackSeconds;
          strike(w, z.target);
        }
        continue;
      }
      march(w, z, speedOf(w, z) * dt);
    }
  },
};

interface Prey {
  x: number;
  y: number;
  /** Their home, to take the bitten from; -1 if they have none here. */
  home: number;
  caught: () => void;
}

/** Everyone out on foot: people walking about, walking to be tested, and scientists. */
function streetPeople(w: World): SpatialHash<Prey> {
  const hash = new SpatialHash<Prey>(ZOMBIES.chaseM);
  for (const c of w.transport.walkers) if (!c.dead) hash.insert({ x: c.x, y: c.y, home: c.home, caught: () => (c.dead = true) });
  for (const v of w.testing.visitors) if (!v.dead && !v.route) hash.insert({ x: v.x, y: v.y, home: v.home, caught: () => (v.dead = true) });
  // A scientist caught is lost by the scientists' own rules; here they are only chased.
  // Only at a door are they out of the car and on foot.
  for (const s of w.scientists.list) if (!s.dead && s.phase === 'sampling') hash.insert({ x: s.x, y: s.y, home: -1, caught: () => {} });
  return hash;
}

/** The dead go for anyone out on the street before any door. Returns whether it was chasing. */
function chase(w: World, z: Zombie, prey: SpatialHash<Prey>, dt: number): boolean {
  const here = districtOfCell(w, w.grid.cellAt(z.x, z.y));
  const across = (q: Prey) => {
    const there = districtOfCell(w, w.grid.cellAt(q.x, q.y));
    return there !== here && [here, there].some((d) => d >= 0 && isCutOff(w, w.city.districts[d]));
  };
  const p = prey.nearest(z.x, z.y, ZOMBIES.chaseM, (q) => !across(q) && clearLine(w.grid, z.x, z.y, q.x, q.y));
  if (!p) return false;
  z.heading = Math.atan2(p.y - z.y, p.x - z.x);
  moveToward(w.grid, z, p.x, p.y, speedOf(w, z) * dt);
  // Its old path no longer starts where it is.
  z.path = null;
  z.target = null;
  if (distance(z, p) > ZOMBIES.catchM || z.cooldown > 0) return true;
  z.cooldown = ZOMBIES.attackSeconds;
  p.caught();
  if (p.home < 0) return true;
  const home = w.city.homes[p.home];
  if (home.residents <= 0) return true;
  home.residents--;
  // Some turn where they fall; the rest make it home bitten.
  if (w.rng.next() < ZOMBIES.turnOnBite * virusMod(w, 'bite')) {
    spawnZombie(w, p.x, p.y);
    w.infection.byDistrict[home.district].turned++;
  } else fallSick(w, home, 1, true);
  return true;
}

/** Goes to the nearest noise it can hear, or as near as its side of a closed border lets it. Returns whether it heard one. */
function listen(w: World, z: Zombie, dt: number): boolean {
  const here = districtOfCell(w, w.grid.cellAt(z.x, z.y));
  const n = heardFrom(w, z, (q) => goalFor(w, here, q) >= 0);
  if (!n) {
    if (z.heard !== 0) {
      z.heard = 0;
      z.path = null;
    }
    return false;
  }
  const goal = goalFor(w, here, n);
  z.target = null;
  if (z.heard !== n.id || z.goal !== goal || !z.path) {
    z.heard = n.id;
    z.goal = goal;
    z.path = route(w, w.grid.cellAt(z.x, z.y), goal);
    z.pathAt = 0;
    z.movedAt = w.t;
  }
  if (Math.hypot(w.grid.centreX(goal) - z.x, w.grid.centreY(goal) - z.y) > NOISE.arriveM) march(w, z, speedOf(w, z) * dt);
  return true;
}

/**
 * Where a zombie in district `here` goes for a noise: the noise itself, or, across a border that
 * holds it in, the edge of its own district nearest the noise. -1 if it cannot get any nearer.
 */
function goalFor(w: World, here: number, n: Noise): number {
  if (goals.tick !== w.ticks) {
    goals.tick = w.ticks;
    goals.byKey.clear();
  }
  const key = `${here}:${n.id}`;
  let goal = goals.byKey.get(key);
  if (goal === undefined) goals.byKey.set(key, (goal = findGoal(w, here, n)));
  return goal;
}

/** Each tick's goals, shared by every zombie in the same district hearing the same noise. */
const goals = { tick: -1, byKey: new Map<string, number>() };

function findGoal(w: World, here: number, n: Noise): number {
  const cell = w.grid.cellAt(n.x, n.y);
  if (cell < 0) return -1;
  const there = districtOfCell(w, cell);
  const held = (d: number) => d >= 0 && isCutOff(w, w.city.districts[d]);
  if (there === here || (!held(here) && !held(there))) return cell;
  if (!held(here)) return -1;
  let best = -1;
  let bestD = Infinity;
  for (const c of perimeterOf(w, w.city.districts[here])) {
    const d = Math.hypot(w.grid.centreX(c) - n.x, w.grid.centreY(c) - n.y);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

const speedOf = (w: World, z: Zombie) => z.speed * virusMod(w, 'zombieSpeed') * (1 + ZOMBIES.nightSpeed * virusMod(w, 'nightSpeed') * w.dark);

const occupied = (b: Building) => (b.kind === 'home' ? !b.home.breached : !b.shelter.overrun) && headcount(placeOf(b)) > 0;

const placeOf = (b: Building) => (b.kind === 'home' ? b.home : b.shelter);

function occupiedBuildings(w: World): Building[] {
  const out: Building[] = [];
  for (const home of w.city.homes) if (occupied({ kind: 'home', home })) out.push({ kind: 'home', home });
  for (const shelter of w.city.shelters) if (occupied({ kind: 'shelter', shelter })) out.push({ kind: 'shelter', shelter });
  return out;
}

const districtOfCell = (w: World, cell: number) => (cell >= 0 ? w.city.districtOf[cell] : -1);

function retarget(w: World, z: Zombie, targets: Building[]): void {
  const here = districtOfCell(w, w.grid.cellAt(z.x, z.y));
  const sealedHere = here >= 0 && isCutOff(w, w.city.districts[here]);
  // A quarantine keeps the dead on their own side of its border.
  const reachable = targets.filter((b) => {
    const d = placeOf(b).district;
    if (sealedHere) return d === here;
    return d === here || !isCutOff(w, w.city.districts[d]);
  });
  // The dead follow the dead: one near a zombie that has picked a building often goes for it too.
  const herd = w.zombies.hash.nearest(z.x, z.y, ZOMBIES.herdM, (o) => o !== z && !o.dead && o.target !== null && reachable.some((b) => placeOf(b) === placeOf(o.target as Building)));
  if (herd?.target && w.rng.next() < ZOMBIES.herdChance) {
    setTarget(w, z, herd.target);
    return;
  }
  const nearest = reachable
    .map((b) => ({ b, d: distance(placeOf(b), z) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, ZOMBIES.targetChoices);
  if (nearest.length === 0) return;
  setTarget(w, z, nearest[Math.floor(w.rng.next() * nearest.length)].b);
}

function setTarget(w: World, z: Zombie, pick: Building): void {
  const door = placeOf(pick).doors.find((d) => w.grid.open(d)) ?? placeOf(pick).doors[0];
  z.target = pick;
  z.path = route(w, w.grid.cellAt(z.x, z.y), door);
  z.pathAt = 0;
  z.movedAt = w.t;
}

function atDoor(w: World, z: Zombie, b: Building): boolean {
  return placeOf(b).doors.some((d) => Math.hypot(w.grid.centreX(d) - z.x, w.grid.centreY(d) - z.y) <= ZOMBIES.reachM);
}

function march(w: World, z: Zombie, step: number): void {
  const { grid } = w;
  const before = z.pathAt;
  const cell = grid.cellAt(z.x, z.y);
  const next = z.path && z.pathAt < z.path.length ? z.path[z.pathAt] : -1;
  // Stopped at a quarantined border: turn back and find something on this side.
  const from = districtOfCell(w, cell);
  const to = districtOfCell(w, next);
  if (next >= 0 && from >= 0 && to >= 0 && from !== to && (isCutOff(w, w.city.districts[from]) || isCutOff(w, w.city.districts[to]))) {
    z.target = null;
    z.path = null;
    return;
  }
  if (walkPath(grid, z, step)) {
    z.target = null;
    return;
  }
  if (z.pathAt > before) z.movedAt = w.t;
  else if (z.path && w.t - z.movedAt > ZOMBIES.stuckSeconds) {
    z.x = grid.centreX(z.path[z.pathAt]);
    z.y = grid.centreY(z.path[z.pathAt]);
    z.movedAt = w.t;
  }
  if (z.path && z.pathAt < z.path.length) {
    const c = z.path[z.pathAt];
    z.heading = Math.atan2(grid.centreY(c) - z.y, grid.centreX(c) - z.x);
  }
}

/** A blow on a door; when it gives, everyone inside is bitten. */
function strike(w: World, b: Building): void {
  const p = placeOf(b);
  p.hp -= 1;
  if (p.hp > 0) return;
  const where = w.places.describe(p.x, p.y);
  // Most are bitten and the rest run for the nearest shelter with room, or are caught if there is
  // none. Some of the bitten turn on the spot; the others fall sick and turn before long.
  const healthy = b.kind === 'home' ? b.home.residents : b.shelter.occupants;
  const bitten = Math.ceil(healthy * ZOMBIES.breachBite);
  const fled = flee(w, p, healthy - bitten, p.district);
  const caught = healthy - fled;
  const turned = Math.min(caught, Math.round(bitten * ZOMBIES.turnOnBite * virusMod(w, 'bite')));
  const door = p.doors[0];
  for (let i = 0; i < turned; i++) spawnZombie(w, w.grid.centreX(door) + w.rng.range(-1.5, 1.5), w.grid.centreY(door) + w.rng.range(-1.5, 1.5));
  w.infection.byDistrict[p.district].turned += turned;
  fallSick(w, p, caught - turned, true);
  if (b.kind === 'home') {
    b.home.breached = true;
    b.home.residents = 0;
    w.say('breach', 'warn', `Zombies broke into a home ${where}`, p, p.district);
  } else {
    b.shelter.overrun = true;
    b.shelter.occupants = 0;
    w.say('breach', 'danger', `${b.shelter.name} has been overrun`, p, p.district);
  }
}

/**
 * Sends people fleeing a break-in to the nearest shelters with room that they can get to: inside a
 * cut-off district, only its own. Returns how many got there.
 */
function flee(w: World, from: { x: number; y: number }, n: number, district: number): number {
  let left = n;
  const shut = isCutOff(w, w.city.districts[district]);
  const reachable = (s: { district: number }) => (shut ? s.district === district : s.district === district || !isCutOff(w, w.city.districts[s.district]));
  const open = w.city.shelters.filter((s) => hasRoom(s) && reachable(s)).sort((a, b) => distance(a, from) - distance(b, from));
  for (const s of open) {
    if (left <= 0) break;
    const k = Math.min(left, s.capacity - headcount(s));
    s.occupants += k;
    left -= k;
  }
  return n - left;
}

function route(w: World, from: number, to: number): number[] {
  return findPath(w.grid, from, to) ?? [];
}
