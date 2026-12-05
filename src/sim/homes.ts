import { evolve } from './virus.ts';
import { localPanic } from './wards.ts';
import { reportOutbreak, seenAt } from './outbreaks.ts';
import { polygonArea, polygonCentroid } from '../map/geom.ts';
import { entranceCells } from '../map/grid.ts';
import { HOME, PANIC, VIRUS } from './config.ts';
import { UNREACHED } from './flowfield.ts';
import { directiveAtCell, intentFor } from './directives.ts';
import { headline } from './narrative.ts';
import { addPanic } from './panic.ts';
import type { Intent } from './types.ts';
import type { Civilian, Home, World } from './world.ts';

const HOMES_BREACHED_HEADLINE_AT = 3;
/** How dark it must be for the curfew to keep people in. */
const CURFEW_DARK = 0.5;

export const homeHeadcount = (h: Home) => h.residents + h.incubating.length;
export const isHomeOccupied = (h: Home) => h.active && !h.breached && homeHeadcount(h) > 0;

export function createHomes(w: World): void {
  for (const b of w.map.buildings) {
    if (b.poi) continue;
    const doors = entranceCells(w.grid, b.pts, HOME.doors);
    if (doors.length === 0) continue;
    const id = w.homes.length;
    for (const d of doors) {
      if (w.homeDoorOf[d] < 0) w.homeDoorOf[d] = id;
      else w.sharedHomeDoors.set(d, [...(w.sharedHomeDoors.get(d) ?? []), id]);
    }
    const [x, y] = polygonCentroid(b.pts);
    const maxHp = Math.min(HOME.maxHp, HOME.baseHp + HOME.hpPerLevel * b.levels);
    w.homes.push({
      id,
      x,
      y,
      cell: w.grid.cellAt(x, y),
      pts: b.pts,
      levels: b.levels,
      doors,
      residents: 0,
      incubating: [],
      hp: maxHp,
      maxHp,
      breached: false,
      active: false,
      lastAttackedAt: -Infinity,
      releaseTimer: 0,
      targetShelter: -1,
    });
  }
}

/** Opens the homes in a newly cordoned ring and returns them. */
export function openHomes(w: World, inRing: (x: number, y: number) => boolean): Home[] {
  const opened = w.homes.filter((h) => !h.active && inRing(h.x, h.y));
  for (const h of opened) h.active = true;
  w.homesDirty = true;
  return opened;
}

/** Shares `total` residents among homes by floor area × levels; returns how many were placed. */
export function populateHomes(w: World, homes: Home[], total: number): number {
  const weights = homes.map((h) => polygonArea(h.pts) * h.levels);
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return 0;
  let placed = 0;
  homes.forEach((h, k) => {
    const expected = (weights[k] / sum) * total;
    const n = Math.floor(expected) + (w.rng.next() < expected % 1 ? 1 : 0);
    h.residents += n;
    placed += n;
  });
  return placed;
}

export function updateHomes(w: World, dt: number): void {
  const { bands } = PANIC;

  for (const h of w.homes) {
    if (!h.active || h.breached) continue;
    if (w.knownCells.length > 0 && !w.knownCells[h.cell]) continue;
    // Each ward's people act on its own mood: low compliance means people leave whatever they are told.
    const p = localPanic(w, h);
    const selfShelter = p >= bands.uneasy && p < bands.panicked ? ((p - bands.uneasy) / (bands.panicked - bands.uneasy)) * PANIC.selfShelterRate : 0;
    const selfEvacuate =
      p >= bands.panicked ? ((p - bands.panicked) / (100 - bands.panicked)) * PANIC.selfEvacuateRate * (p >= bands.riot ? 2 : 1) : 0;
    if (h.incubating.length > 0) {
      for (let i = 0; i < h.incubating.length; i++) h.incubating[i] -= dt;
      if (h.incubating.some((t) => t <= 0)) {
        breachHome(w, h, 'inside');
        continue;
      }
    }
    if (h.residents <= 0) continue;

    // Sealed homes let nobody out; under curfew, nobody leaves on their own after dark.
    if (h.sealed) continue;
    const curfew = w.curfew && w.dark > CURFEW_DARK;
    const d = directiveAtCell(w, h.cell);
    if (d === 'normal') {
      // An ordinary day: people pop out to the shops, fewer by night and none once they're uneasy.
      if (curfew || p >= bands.uneasy || nearOutbreak(w, h)) continue;
      if (w.rng.next() < h.residents * HOME.errandPerSec * (1 - w.dark) * dt) release(w, h, 'errand');
      continue;
    }
    if (d !== 'stay') {
      h.releaseTimer -= dt;
      if (h.releaseTimer > 0) continue;
      h.releaseTimer = HOME.releaseInterval * w.rng.range(0.7, 1.3);
      release(w, h, intentFor(d));
    } else if (curfew) {
      continue;
    } else if (selfShelter > 0 && w.rng.next() < selfShelter * dt) {
      release(w, h, 'shelter');
    } else if (selfEvacuate > 0 && w.rng.next() < selfEvacuate * dt) {
      release(w, h, 'evacuate');
    }
  }
}

/** Word gets around: nobody near an outbreak still running goes out to the shops. */
function nearOutbreak(w: World, at: { x: number; y: number }): boolean {
  return w.outbreaks.some((o) => !o.contained && Math.hypot(o.x - at.x, o.y - at.y) < o.radius + HOME.errandOutbreakClearance);
}

/** An occupied home this door cell opens into, if any; neighbouring buildings can share a door. */
export function occupiedHomeAt(w: World, cell: number): Home | undefined {
  const first = w.homeDoorOf[cell];
  if (first < 0) return undefined;
  if (isHomeOccupied(w.homes[first])) return w.homes[first];
  for (const id of w.sharedHomeDoors.get(cell) ?? []) if (isHomeOccupied(w.homes[id])) return w.homes[id];
  return undefined;
}

/** An intact home this door cell opens into, for someone heading indoors. */
export function intactHomeAt(w: World, cell: number): Home | undefined {
  const first = w.homeDoorOf[cell];
  if (first < 0) return undefined;
  const ids = [first, ...(w.sharedHomeDoors.get(cell) ?? [])];
  const id = ids.find((i) => w.homes[i].active && !w.homes[i].breached);
  return id === undefined ? undefined : w.homes[id];
}

export function enterHome(h: Home, c: Civilian): boolean {
  if (!h.active || h.breached) return false;
  if (c.incubation >= 0) h.incubating.push(c.incubation);
  else h.residents++;
  return true;
}

export function damageHome(w: World, h: Home): void {
  h.lastAttackedAt = w.t;
  h.hp -= 1;
  if (h.hp <= 0) breachHome(w, h, 'break-in');
}

/** Destroys a home outright (an air strike); returns how many people inside were killed. */
export function breachHomeBy(w: World, h: Home): number {
  const people = homeHeadcount(h);
  h.residents = 0;
  h.incubating = [];
  h.breached = true;
  h.hp = 0;
  w.homesDirty = true;
  return people;
}

function breachHome(w: World, h: Home, cause: 'inside' | 'break-in'): void {
  const people = homeHeadcount(h);
  const share = Math.round(people * HOME.breachZombieShare);
  // A sealed home is lost with everyone in it, but nothing gets out; the vaccinated don't turn.
  const contained = cause === 'inside' && h.sealed;
  const zombies = contained || h.immune ? 0 : Math.min(HOME.maxBreachZombies, cause === 'inside' ? Math.max(1, share) : share);
  const survivors = Math.min(HOME.maxBreachSurvivors, Math.max(0, people - zombies));
  h.residents = 0;
  h.incubating = [];
  h.breached = true;
  h.hp = 0;
  spawnAtDoors(w, h, zombies, (x, y) => w.spawnZombie(x, y));
  if (contained) {
    h.residents = 0;
    w.samples++;
    w.say('home-breached', 'warn', `A carrier turned inside a sealed home ${w.places.describe(h.x, h.y)}: nobody got out`, h);
    return;
  }
  if (cause === 'inside' && zombies > 0) reportOutbreak(w, h, seenAt(w, h));
  spawnAtDoors(w, h, survivors, (x, y) => w.spawnCivilian(x, y, 'flee'));
  w.stats.turned += zombies;
  w.stats.homesBreached++;
  evolve(w, VIRUS.points.homeBreached);
  w.day.homesBreached++;
  w.homesDirty = true;
  if (seenAt(w, h)) addPanic(w, PANIC.homeBreached, 'homes', h);

  const place = w.places.describe(h.x, h.y);
  const text = cause === 'inside' ? `Infection spread inside a home ${place}` : `Zombies broke into a home ${place}`;
  w.say('home-breached', 'danger', text, h);
  if (w.day.homesBreached === HOMES_BREACHED_HEADLINE_AT) headline(w, 'homes-breached', place);
}

function release(w: World, h: Home, intent: Intent): void {
  const door = openDoor(w, h.doors);
  if (door < 0) return;
  h.residents--;
  const p = w.pointIn(door);
  const c = w.spawnCivilian(p.x, p.y, intent, intent === 'shelter' ? h.targetShelter : -1);
  // An errand's timer is the time spent at the shop: it starts when they get there.
  if (intent === 'errand') c.timer = 0;
}

function spawnAtDoors(w: World, h: Home, n: number, spawn: (x: number, y: number) => void): void {
  for (let i = 0; i < n; i++) {
    const door = openDoor(w, h.doors);
    if (door < 0) return;
    const p = w.pointIn(door);
    spawn(p.x, p.y);
  }
}

/**
 * A random open door that connects to the street network. Some doors open onto sealed courtyards;
 * anyone spawned there could never be reached, and a zombie there would stall the day forever.
 */
export function openDoor(w: World, doors: number[]): number {
  const usable = (d: number) => w.grid.open(d) && w.exitField.dist[d] !== UNREACHED;
  for (let tries = 0; tries < 4; tries++) {
    const d = w.rng.pick(doors);
    if (usable(d)) return d;
  }
  return doors.find(usable) ?? -1;
}
