import { WATER } from '../map/grid.ts';
import { WARDS } from './config.ts';
import { headcount } from './shelters.ts';
import type { Point, Ward, World } from './world.ts';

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
  w.say('secured', 'good', `${ward.name} is now under your administration`, ward);
  return true;
}

export function develop(w: World, ward: Ward): boolean {
  if (ward.status !== 'claimed' || !w.spend(WARDS.developCost, `developing ${ward.name}`)) return false;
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
    supplies += Math.round((WARDS.yieldBase + people * WARDS.yieldPerPerson) * scale);
    authority += WARDS.authorityPerWard;
  }
  w.gain({ supplies });
  w.gainAuthority(authority, 'review');
  return { supplies, authority };
}
