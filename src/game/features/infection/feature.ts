import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { headcount, homesIn } from '../city/queries.ts';
import type { District, Home } from '../city/types.ts';
import { cureMod, isCured } from '../cure/queries.ts';
import { contactFactor, isCutOff, measuresOf } from '../measures/queries.ts';
import { borderFactor } from '../testing/queries.ts';
import { virusMod } from '../virus/queries.ts';
import { flee, spawnZombie } from '../zombies/api.ts';
import { bite, fallSick, healthyOf, infect, isOpen, placesByDistrict, weightedPick, type Place } from './api.ts';
import { INFECTION } from './config.ts';

interface Count {
  /** Carriers who mix with others: the hidden infected, and the sick counted heavier. */
  spreaders: number;
  hidden: number;
  sick: number;
}

/**
 * The outbreak, in three stages: the infected carry it unseen and pass it to those they live with
 * and the streets around them, so it creeps outward from where it starts; then they fall sick,
 * which everyone sees; then they turn, break out as zombies and bite whoever is with them.
 */
export const infection: Feature = {
  name: 'infection',
  init(w) {
    w.infection = {
      byDistrict: w.city.districts.map(() => ({ turned: 0, found: 0, measured: 0, measuredAt: -1, spreadCarry: 0, sickCarry: 0 })),
      origin: { x: w.city.hq.x, y: w.city.hq.y, district: -1 },
      reported: [],
    };
    seedPatientZero(w);
  },
  tick(w, dt) {
    const places = placesByDistrict(w);
    const counts = w.city.districts.map((d) => count(places[d.id]));
    const rate = INFECTION.contactRate * virusMod(w, 'contact');
    for (const d of w.city.districts) {
      const here = places[d.id];
      const s = w.infection.byDistrict[d.id];
      if (isCured(w, d)) {
        recover(here, dt);
        continue;
      }
      const c = counts[d.id];
      s.spreadCarry += rate * contactFactor(w, d) * c.spreaders * dt;
      while (s.spreadCarry >= 1) {
        s.spreadCarry -= 1;
        const from = weightedPick(w, here, spreadersOf);
        if (!from) break;
        const met = contact(w, from, here);
        if (met && w.rng.next() * headcount(met) < healthyOf(met)) infect(met, 1);
      }
      s.sickCarry += (c.hidden * dt) / (INFECTION.incubationSeconds * virusMod(w, 'incubation'));
      while (s.sickCarry >= 1) {
        s.sickCarry -= 1;
        const p = weightedPick(w, here, (x) => x.infected);
        if (!p) break;
        p.infected--;
        fallSick(w, p, 1);
      }
      if (w.t < INFECTION.graceSeconds) continue;
      for (const p of here) {
        const due = p.ill.filter((i) => i.turnsAt <= w.t).length;
        for (let k = 0; k < due; k++) turn(w, d, p);
      }
    }
  },
};

/** How many a place's carriers count for in spreading it: the hidden, and the sick counted heavier. */
function spreadersOf(p: Place): number {
  if (!isOpen(p)) return 0;
  let n = p.infected;
  for (const i of p.ill) n += INFECTION.sickContagion * (i.confirmed ? INFECTION.isolatedContagion : 1);
  return n;
}

/**
 * Who a carrier from `from` meets: mostly the people they live with and those a street or two away,
 * across a district border only if neither side is cut off; now and then anyone in their district.
 */
function contact(w: World, from: Place, district: Place[]): Place | undefined {
  if (w.rng.next() < INFECTION.farContact) return weightedPick(w, district, (p) => (isOpen(p) ? headcount(p) : 0));
  const near = nearby(w);
  const d = w.city.districts[from.district];
  const shut = isCutOff(w, d);
  // Kept indoors, people see less of everyone else and more of the people they live with.
  const household = INFECTION.householdContact * (measuresOf(w, d).curfew ? INFECTION.curfewHousehold : 1);
  const range = INFECTION.contactRangeM;
  const bx = Math.floor(from.x / near.size);
  const by = Math.floor(from.y / near.size);
  const reach = Math.ceil((range * INFECTION.contactReach) / near.size);
  const found: Place[] = [];
  const weights: number[] = [];
  let total = 0;
  for (let y = by - reach; y <= by + reach; y++) {
    for (let x = bx - reach; x <= bx + reach; x++) {
      for (const p of near.buckets.get(x * BUCKET_KEY + y) ?? []) {
        if (!isOpen(p)) continue;
        let k = headcount(p) * Math.exp(-Math.hypot(p.x - from.x, p.y - from.y) / range);
        if (p === from) k *= household;
        if (p.district !== from.district) {
          const other = w.city.districts[p.district];
          if (shut || isCutOff(w, other) || isCured(w, other)) continue;
          k *= borderFactor(w, other, d) * contactFactor(w, other);
        }
        if (k <= 0) continue;
        found.push(p);
        weights.push(k);
        total += k;
      }
    }
  }
  let r = w.rng.next() * total;
  for (let i = 0; i < found.length; i++) {
    r -= weights[i];
    if (r < 0) return found[i];
  }
  return undefined;
}

const BUCKET_KEY = 1 << 16;

interface Nearby {
  size: number;
  buckets: Map<number, Place[]>;
}

/** Every home and shelter by square of the map, for finding who lives near whom: built once a city. */
const NEARBY = new WeakMap<object, Nearby>();
function nearby(w: World): Nearby {
  let n = NEARBY.get(w.city);
  if (n) return n;
  const size = INFECTION.contactRangeM;
  const buckets = new Map<number, Place[]>();
  for (const p of [...w.city.homes, ...w.city.shelters]) {
    const key = Math.floor(p.x / size) * BUCKET_KEY + Math.floor(p.y / size);
    const list = buckets.get(key);
    if (list) list.push(p);
    else buckets.set(key, [p]);
  }
  n = { size, buckets };
  NEARBY.set(w.city, n);
  return n;
}

function count(here: Place[]): Count {
  const c: Count = { spreaders: 0, hidden: 0, sick: 0 };
  for (const p of here) {
    c.hidden += p.infected;
    c.sick += p.ill.length;
    c.spreaders += spreadersOf(p);
  }
  return c;
}

/** The sick person whose time has come turns: the one with the earliest time. */
function turn(w: World, d: District, p: Place): void {
  let first = 0;
  for (let k = 1; k < p.ill.length; k++) if (p.ill[k].turnsAt < p.ill[first].turnsAt) first = k;
  p.ill.splice(first, 1);
  w.infection.byDistrict[d.id].turned++;
  const door = p.doors[0];
  spawnZombie(w, w.grid.centreX(door), w.grid.centreY(door));
  if (!isOpen(p)) return;
  bite(w, p, Math.round(healthyOf(p) * INFECTION.housemateBite * cureMod(w, 'housemateBite')));
  if ('residents' in p) wreck(w, p);
}

/**
 * An outbreak at home leaves it in ruins: whoever was not bitten runs for a shelter, and anyone who
 * cannot get to one is caught. Carriers nobody knew about are trapped in the rubble with the sick.
 */
function wreck(w: World, h: Home): void {
  const fled = flee(w, h, h.residents, h.district);
  h.residents -= fled;
  bite(w, h, h.residents);
  h.breached = true;
  h.suspect = 0;
  w.note('breach', `Someone turned at home ${w.places.describe(h.x, h.y)}: the house is wrecked`, h, h.district);
}

function recover(here: Place[], dt: number): void {
  for (const p of here) {
    const ill = p.infected + p.ill.length;
    if (ill === 0) continue;
    const k = Math.min(ill, Math.max(1, Math.round(ill * dt)));
    const fromSick = Math.min(p.ill.length, k);
    p.ill.splice(0, fromSick);
    p.infected -= k - fromSick;
    if ('residents' in p) p.residents += k;
    else p.occupants += k;
  }
}

/**
 * The first cases: a few people in one home away from the command post, some already sick, the rest
 * hidden. Other households across the city call in sick too, with something else: they look the
 * same until a sample is tested.
 */
function seedPatientZero(w: World): void {
  const hq = w.city.hq;
  const need = INFECTION.patientZeroSick + INFECTION.patientZeroHidden;
  const far = w.city.homes.filter((h) => h.residents >= need && Math.hypot(h.x - hq.x, h.y - hq.y) > 150);
  const home = far.length ? w.rng.pick(far) : w.city.homes.find((h) => h.residents > 0);
  if (!home) return;
  home.residents -= INFECTION.patientZeroSick;
  fallSick(w, home, INFECTION.patientZeroSick);
  for (const i of home.ill) i.turnsAt = w.t + w.rng.range(...INFECTION.patientZeroTurnSeconds);
  infect(home, INFECTION.patientZeroHidden);
  w.infection.origin = { x: home.x, y: home.y, district: home.district };
  const reported = [home];
  const others = w.rng.shuffle(w.city.districts.filter((d) => d.id !== home.district));
  for (const d of others) {
    if (reported.length >= INFECTION.reportedHomes) break;
    const candidates = homesIn(w, d).filter((h) => h.residents >= 2);
    if (candidates.length === 0) continue;
    const h = w.rng.pick(candidates);
    h.suspect = Math.round(w.rng.range(...INFECTION.suspectSick));
    reported.push(h);
  }
  w.infection.reported = reported.map((h) => h.id);
  w.say('outbreak', 'danger', `${reported.length} households have called in sick with something nobody recognises. Send scientists to take samples: the hospital will find which is real.`);
}
