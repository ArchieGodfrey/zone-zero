import type { Feature } from '../../core/feature.ts';
import { distance, walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import { CELL } from '../../../map/grid.ts';
import { SpatialHash } from '../../core/spatial.ts';
import type { World } from '../../core/world.ts';
import { SIREN } from '../abilities/config.ts';
import { sirenNear } from '../abilities/queries.ts';
import type { Siren } from '../abilities/types.ts';
import { hasRoom } from '../city/queries.ts';
import { virusMod } from '../virus/queries.ts';
import { spawnZombie } from './api.ts';
import type { Building } from '../city/types.ts';
import { isSealed } from '../measures/queries.ts';
import { damageSquad, squadNear } from '../squads/api.ts';
import { ZOMBIES } from './config.ts';
import type { Zombie } from './types.ts';

/**
 * The turned: each goes for one of the occupied buildings nearest it, breaks the door down and
 * bites everyone inside, then picks another. Squads in reach get attacked instead. Quarantined
 * district borders hold them in.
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
      const siren = sirenNear(w, z.x, z.y, SIREN.radius);
      if (siren) {
        lure(w, z, siren, speedOf(w, z) * dt);
        continue;
      }
      if (z.luredTo) {
        z.luredTo = undefined;
        z.path = null;
      }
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

const speedOf = (w: World, z: Zombie) => z.speed * virusMod(w, 'zombieSpeed') * (1 + ZOMBIES.nightSpeed * virusMod(w, 'nightSpeed') * w.dark);

const occupied = (b: Building) =>
  b.kind === 'home' ? !b.home.breached && b.home.residents + b.home.infected > 0 : !b.shelter.overrun && b.shelter.occupants + b.shelter.infected > 0;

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
  const sealedHere = here >= 0 && isSealed(w, w.city.districts[here]);
  // A quarantine keeps the dead on their own side of its border.
  const reachable = targets.filter((b) => {
    const d = placeOf(b).district;
    if (sealedHere) return d === here;
    return d === here || !isSealed(w, w.city.districts[d]);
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
  if (next >= 0 && from >= 0 && to >= 0 && from !== to && (isSealed(w, w.city.districts[from]) || isSealed(w, w.city.districts[to]))) {
    z.target = null;
    z.path = null;
    return;
  }
  // A barricade in the way is battered down a blow at a time.
  if (next >= 0 && grid.barricade[next] > 0 && Math.hypot(grid.centreX(next) - z.x, grid.centreY(next) - z.y) < CELL * 1.3) {
    if (z.cooldown <= 0) {
      z.cooldown = ZOMBIES.attackSeconds;
      grid.barricade[next]--;
      if (grid.barricade[next] === 0) w.abilities.barricadeVersion++;
    }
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
  // Some are bitten; the rest run for the nearest shelter with room, or are caught if there is none.
  const people = b.kind === 'home' ? b.home.residents : b.shelter.occupants;
  const bitten = Math.ceil(people * ZOMBIES.breachBite);
  const fled = flee(w, p, people - bitten);
  // Some of the bitten turn on the spot and join the horde at the door.
  const turned = Math.min(bitten, Math.round(bitten * ZOMBIES.turnOnBite * virusMod(w, 'bite')));
  const door = p.doors[0];
  for (let i = 0; i < turned; i++) spawnZombie(w, w.grid.centreX(door) + w.rng.range(-1.5, 1.5), w.grid.centreY(door) + w.rng.range(-1.5, 1.5));
  w.infection.byDistrict[p.district].turned += turned;
  if (b.kind === 'home') {
    b.home.breached = true;
    b.home.infected += people - fled - turned;
    b.home.residents = 0;
    w.say('breach', 'warn', `Zombies broke into a home ${where}`, p, p.district);
  } else {
    b.shelter.overrun = true;
    b.shelter.infected += people - fled - turned;
    b.shelter.occupants = 0;
    w.say('breach', 'danger', `${b.shelter.name} has been overrun`, p, p.district);
  }
}

/** Sends people fleeing a break-in to the nearest shelters with room; returns how many got there. */
function flee(w: World, from: { x: number; y: number }, n: number): number {
  let left = n;
  const open = w.city.shelters.filter(hasRoom).sort((a, b) => distance(a, from) - distance(b, from));
  for (const s of open) {
    if (left <= 0) break;
    const k = Math.min(left, s.capacity - s.occupants - s.infected);
    s.occupants += k;
    left -= k;
  }
  return n - left;
}

/** Round barricades if there is a way; through them if there is not. */
function route(w: World, from: number, to: number): number[] {
  return findPath(w.grid, from, to, false) ?? findPath(w.grid, from, to, true) ?? [];
}

/** Drawn to a siren: walks to it and milles about there until it stops. */
function lure(w: World, z: Zombie, siren: Siren, step: number): void {
  if (z.luredTo !== siren) {
    z.luredTo = siren;
    z.target = null;
    const goal = w.grid.nearestOpen(w.grid.cellAt(siren.x, siren.y), 6);
    z.path = goal >= 0 ? route(w, w.grid.cellAt(z.x, z.y), goal) : null;
    z.pathAt = 0;
    z.movedAt = w.t;
  }
  if (z.path) march(w, z, step);
}
