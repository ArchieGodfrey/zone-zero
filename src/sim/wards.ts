import { CELL, WATER } from '../map/grid.ts';
import { PARTIES, WARDS } from './config.ts';
import { deployStationedSquad, headcount } from './shelters.ts';
import { isHqShelter } from './supplies.ts';
import { announceLandmark } from './landmarks.ts';
import type { Point, Ward, World } from './world.ts';
import type { Stock } from './types.ts';

const NONE = -1;

/**
 * Splits the city into wards: seeds spread as far apart as they can go (the first at the command
 * post), each cell going to the seed it is closest to on foot, with water as a boundary. Wards are
 * the unit of territory: they are claimed, yield, have their own compliance and can fall.
 */
export function buildWards(w: World): void {
  const { grid } = w;
  const n = grid.w * grid.h;
  const km2 = (n * 9) / 1e6;
  const count = Math.max(WARDS.min, Math.min(WARDS.max, Math.round(km2 / WARDS.km2Each)));
  const land: number[] = [];
  for (let i = 0; i < n; i++) if (grid.terrain[i] !== WATER && !grid.solid(i)) land.push(i);
  if (land.length === 0) return;

  const hq = grid.nearestOpen(grid.cellAt(w.hq.x, w.hq.y), 10);
  const seeds = [hq >= 0 ? hq : land[0]];
  // Farthest-point sampling over a seeded sample of open cells keeps wards evenly sized.
  const sample = Array.from({ length: Math.min(4000, land.length) }, () => land[Math.floor(w.rng.next() * land.length)]);
  const nearestSeed = sample.map((c) => dist2(grid.w, c, seeds[0]));
  while (seeds.length < count) {
    let best = 0;
    for (let k = 1; k < sample.length; k++) if (nearestSeed[k] > nearestSeed[best]) best = k;
    const seed = sample[best];
    seeds.push(seed);
    for (let k = 0; k < sample.length; k++) nearestSeed[k] = Math.min(nearestSeed[k], dist2(grid.w, sample[k], seed));
  }

  const wardOf = new Int16Array(n).fill(NONE);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  seeds.forEach((s, k) => {
    wardOf[s] = k;
    queue[tail++] = s;
  });
  while (head < tail) {
    const i = queue[head++];
    const x = i % grid.w;
    for (const j of [i - 1, i + 1, i - grid.w, i + grid.w]) {
      if (j < 0 || j >= n || (j === i - 1 && x === 0) || (j === i + 1 && x === grid.w - 1)) continue;
      if (wardOf[j] !== NONE || grid.terrain[j] === WATER) continue;
      wardOf[j] = wardOf[i];
      queue[tail++] = j;
    }
  }

  const sums = seeds.map(() => ({ x: 0, y: 0, n: 0 }));
  for (let i = 0; i < n; i++) {
    const k = wardOf[i];
    if (k === NONE) continue;
    sums[k].x += grid.centreX(i);
    sums[k].y += grid.centreY(i);
    sums[k].n++;
  }
  const used = new Map<string, number>();
  w.wards = seeds.map((seed, k): Ward => {
    const c = sums[k].n ? { x: sums[k].x / sums[k].n, y: sums[k].y / sums[k].n } : { x: grid.centreX(seed), y: grid.centreY(seed) };
    const street = w.places.streetNear(c.x, c.y, 160) ?? w.places.streetNear(grid.centreX(seed), grid.centreY(seed), 300) ?? `Ward ${k + 1}`;
    const seen = used.get(street) ?? 0;
    used.set(street, seen + 1);
    return {
      id: k,
      name: seen ? `${street} ${['North', 'South', 'East', 'West'][seen % 4]}` : street,
      x: c.x,
      y: c.y,
      cells: sums[k].n,
      status: 'unclaimed',
      known: false,
      panic: 0,
      neighbours: [],
      fallenAt: -Infinity,
    };
  });
  const links = new Set<string>();
  for (let i = 0; i < n; i++) {
    const a = wardOf[i];
    if (a === NONE) continue;
    for (const j of [i + 1, i + grid.w]) {
      if (j >= n || (j === i + 1 && i % grid.w === grid.w - 1)) continue;
      const b = wardOf[j];
      if (b === NONE || b === a) continue;
      links.add(a < b ? `${a},${b}` : `${b},${a}`);
    }
  }
  for (const l of links) {
    const [a, b] = l.split(',').map(Number);
    w.wards[a].neighbours.push(b);
    w.wards[b].neighbours.push(a);
  }
  w.wardOf = wardOf;
  w.wards[0].status = 'claimed';
  w.knownCells = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (wardOf[i] === NONE) w.knownCells[i] = 1;
  revealWard(w, w.wards[0], false);
  w.storesFor = (at) => poolOf(w, at ? (wardAt(w, at) ?? w.wards[0]) : w.wards[0]);
}

const dist2 = (gw: number, a: number, b: number) => ((a % gw) - (b % gw)) ** 2 + (Math.floor(a / gw) - Math.floor(b / gw)) ** 2;

/** The ward a point is in, if any (water and the map's edge belong to none). */
export function wardAt(w: World, p: Point): Ward | undefined {
  const cell = w.grid.cellAt(p.x, p.y);
  if (cell < 0 || !w.wardOf) return undefined;
  const k = w.wardOf[cell];
  if (k !== NONE) return w.wards[k];
  // Buildings and water edges: the ward of the nearest open cell.
  const near = w.grid.nearestOpen(cell, 6);
  return near >= 0 && w.wardOf[near] !== NONE ? w.wards[w.wardOf[near]] : undefined;
}

export const held = (ward: Ward) => ward.status !== 'unclaimed';

/** Roughly how far a district reaches from its middle, as if it were round. */
export const wardRadius = (ward: Ward) => Math.sqrt((ward.cells * CELL * CELL) / Math.PI);

/**
 * A district's stores, the way Civilization counts tiles: the command post's store (in its own
 * district) and every standing public building's in a district you hold. Nothing outside your
 * territory can be spent.
 */
export function poolOf(w: World, ward: Ward): Stock[] {
  if (!held(ward)) return [];
  const out: Stock[] = ward.id === 0 ? [w.stock] : [];
  for (const s of w.shelters) {
    if (!s.active || s.overrun || isHqShelter(w, s) || wardAt(w, s) !== ward) continue;
    out.push(s.store);
  }
  return out;
}

/** Lifts a ward's fog: every cell in it is explored and every building in it found. */
export function revealWard(w: World, ward: Ward, report = true): void {
  if (ward.known || !w.wardOf) return;
  ward.known = true;
  const of = w.wardOf;
  for (let i = 0; i < of.length; i++) {
    if (of[i] !== ward.id) continue;
    w.knownCells[i] = 1;
    w.explored[i] = 1;
  }
  // Buildings are solid, so they have no ward of their own: they belong to the ward around them.
  for (const s of w.shelters) {
    if (!s.active || s.discovered || wardAt(w, s) !== ward) continue;
    s.discovered = true;
    if (report) announceLandmark(w, s);
    deployStationedSquad(w, s);
  }
  for (const h of w.homes) if (wardAt(w, h) === ward) w.explored[h.cell] = 1;
  if (report) w.say('find', 'good', wardReport(w, ward), ward);
}

/** What an exploration party brings back about a ward. */
export function wardReport(w: World, ward: Ward): string {
  const people = wardPeople(w, ward);
  const buildings = w.shelters.filter((s) => s.active && wardAt(w, s) === ward);
  const zombies = w.zombies.filter((z) => !z.dead && wardAt(w, z) === ward).length;
  const outbreaks = w.outbreaks.filter((o) => !o.contained && wardAt(w, { x: o.trueX, y: o.trueY }) === ward).length;
  const parts = [`about ${Math.round(people / 10) * 10} people`, `${buildings.length} public building${buildings.length === 1 ? '' : 's'}`];
  parts.push(zombies === 0 ? 'no sign of the dead' : `around ${Math.max(5, Math.round(zombies / 5) * 5)} of the dead`);
  if (outbreaks > 0) parts.push(`${outbreaks} outbreak${outbreaks === 1 ? '' : 's'} running`);
  return `Report from ${ward.name}: ${parts.join(', ')}.`;
}

export type PartySize = 'small' | 'medium' | 'large';

/** Wards a party can be sent into: unknown, next to one you know. */
export const explorable = (w: World, ward: Ward) => !ward.known && ward.neighbours.some((k) => w.wards[k].known);

/**
 * Sends an exploration party into a ward next to one you know. A bigger party costs more and comes
 * back more often; a party that comes back lifts the ward's fog with its report.
 */
export function sendParty(w: World, ward: Ward, size: PartySize): boolean {
  const spec = PARTIES[size];
  if (!explorable(w, ward)) {
    w.say('info', 'warn', ward.known ? `${ward.name} is already explored` : 'A party can only reach a district next to one you know');
    return false;
  }
  if (!w.spend(spec.cost, 'the exploration party')) return false;
  if (w.rng.next() < spec.chance) {
    revealWard(w, ward);
    return true;
  }
  w.say('info', 'danger', `The party sent into ${ward.name} never came back. Try again with more people.`, ward);
  return false;
}
export const heldWards = (w: World) => w.wards.filter(held);

/** Whether a point lies in territory you hold: where structures can be built. */
export function inTerritory(w: World, p: Point): boolean {
  if (w.wards.length === 0) return true;
  const ward = wardAt(w, p);
  return !!ward && held(ward);
}

/** Panic where a point is: the city's mood plus whatever has happened in that ward. */
export function localPanic(w: World, p: Point): number {
  const ward = wardAt(w, p);
  return Math.min(100, w.panic + (ward?.panic ?? 0));
}

export const compliance = (w: World, ward: Ward) => Math.max(0, Math.round(100 - Math.min(100, w.panic + ward.panic)));

/** People in the ward, as far as anyone knows: residents at home and everyone sheltering in it. */
export function wardPeople(w: World, ward: Ward): number {
  let n = 0;
  for (const h of w.homes) if (h.active && !h.breached && wardAt(w, h) === ward) n += h.residents;
  for (const s of w.shelters) if (s.active && !s.overrun && wardAt(w, s) === ward) n += headcount(s);
  return n;
}

export type AnnexCheck = { ok: true; cost: number } | { ok: false; why: string; cost: number };

export const annexCost = (w: World) => WARDS.annexBase + WARDS.annexPerWard * (heldWards(w).length - 1);

/** Whether a ward can be annexed now, and if not, why not. */
export function canAnnex(w: World, ward: Ward): AnnexCheck {
  const cost = annexCost(w);
  if (held(ward)) return { ok: false, why: 'Already yours', cost };
  if (!ward.known) return { ok: false, why: 'Explore it first', cost };
  if (!ward.neighbours.some((k) => held(w.wards[k]))) return { ok: false, why: 'It must border a ward you hold', cost };
  const shelters = w.shelters.filter((s) => s.active && wardAt(w, s) === ward);
  if (shelters.length > 0 && !shelters.some((s) => s.secured && !s.overrun)) return { ok: false, why: 'Secure one of its public buildings first', cost };
  if (w.outbreaks.some((o) => !o.contained && wardAt(w, o) === ward)) return { ok: false, why: 'An outbreak is still running in it', cost };
  if (w.authority < cost) return { ok: false, why: `Needs ${cost} authority`, cost };
  return { ok: true, cost };
}

export function annex(w: World, ward: Ward): boolean {
  const check = canAnnex(w, ward);
  if (!check.ok) {
    w.say('info', 'warn', `Can't annex ${ward.name}: ${check.why.toLowerCase()}`);
    return false;
  }
  w.authority -= check.cost;
  ward.status = 'claimed';
  w.say('secured', 'good', `${ward.name} is now under your administration. Its buildings' stores are yours to spend there; link it to your other districts with a transport route from a building's Supplies tab, and keep the road guarded.`, ward);
  return true;
}

export function develop(w: World, ward: Ward): boolean {
  if (ward.status !== 'claimed' || !w.spend(WARDS.developCost, `developing ${ward.name}`, ward)) return false;
  ward.status = 'developed';
  w.say('secured', 'good', `${ward.name} is developed: it yields half again and builds faster`, ward);
  return true;
}

/**
 * Once a second: local fear fades; a held ward whose public buildings have all been overrun, or
 * most of whose homes have been broken into, falls out of your control.
 */
export function updateWards(w: World, dt: number): void {
  for (const ward of w.wards) ward.panic = Math.max(0, ward.panic - WARDS.panicDecayPerSec * w.mods.wardCalm * dt);
  if (w.ticks % 20 !== 0) return;
  for (const ward of w.wards) {
    if (!held(ward) || ward.id === 0) continue;
    const shelters = w.shelters.filter((s) => s.active && wardAt(w, s) === ward);
    const homes = w.homes.filter((h) => h.active && wardAt(w, h) === ward);
    const sheltersLost = shelters.length > 0 && shelters.every((s) => s.overrun);
    const homesLost = homes.length > 0 && homes.filter((h) => h.breached).length / homes.length >= WARDS.fallHomeShare;
    if (!sheltersLost && !homesLost) continue;
    ward.status = 'unclaimed';
    ward.fallenAt = w.t;
    w.stats.wardsLost++;
    w.say('shelter-overrun', 'danger', `${ward.name} has fallen: it is no longer yours`, ward);
  }
}

/**
 * Dawn pays every held ward: supplies by the people kept safe in it (half again if developed) and a
 * little authority each.
 */
export function payWards(w: World): { supplies: number; authority: number } {
  let supplies = 0;
  let authority = 0;
  for (const ward of heldWards(w)) {
    const people = wardPeople(w, ward);
    const scale = ward.status === 'developed' ? WARDS.developedYield : 1;
    const paid = Math.round((WARDS.yieldBase + people * WARDS.yieldPerPerson) * scale);
    supplies += paid;
    // Each district's pay goes into its own stores: the first of them, or the command post's.
    const into = poolOf(w, ward)[0] ?? w.stock;
    into.supplies += paid;
    authority += WARDS.authorityPerWard;
  }
  w.gainAuthority(authority, 'review');
  return { supplies, authority };
}
