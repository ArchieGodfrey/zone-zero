import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { homesIn } from '../city/queries.ts';
import type { District } from '../city/types.ts';
import { cureMod, isCured } from '../cure/queries.ts';
import { contactFactor, isCutOff } from '../measures/queries.ts';
import { borderFactor } from '../testing/queries.ts';
import { virusMod } from '../virus/queries.ts';
import { spawnZombie } from '../zombies/api.ts';
import { bite, fallSick, healthyOf, infect, isOpen, placesByDistrict, weightedPick, type Place } from './api.ts';
import { INFECTION } from './config.ts';

interface Count {
  healthy: number;
  /** Carriers who mix with others: the hidden infected, and the sick counted heavier. */
  spreaders: number;
  hidden: number;
  sick: number;
}

/**
 * The outbreak, in three stages: the infected carry it unseen and pass it to those they live
 * alongside (and, more weakly, to the districts next door); then they fall sick, which everyone
 * sees; then they turn, break out as zombies and bite whoever is with them.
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
      s.spreadCarry += pressure(w, d, counts, rate) * dt;
      while (s.spreadCarry >= 1) {
        s.spreadCarry -= 1;
        const p = weightedPick(w, here, healthyOf);
        if (!p) break;
        infect(p, 1);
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

/** New infections a second in a district: from its own carriers, and those next door unless a border holds. */
function pressure(w: World, d: District, counts: Count[], rate: number): number {
  const c = counts[d.id];
  const people = c.healthy + c.spreaders;
  let p = people > 0 ? (rate * contactFactor(w, d) * c.spreaders * c.healthy) / people : 0;
  if (isCutOff(w, d)) return p;
  for (const id of d.neighbours) {
    const nb = w.city.districts[id];
    if (isCutOff(w, nb) || isCured(w, nb)) continue;
    const o = counts[id];
    const theirs = o.healthy + o.spreaders;
    if (theirs > 0) p += (INFECTION.crossShare * borderFactor(w, d, nb) * rate * contactFactor(w, nb) * o.spreaders * c.healthy) / theirs;
  }
  return p;
}

function count(here: Place[]): Count {
  const c: Count = { healthy: 0, spreaders: 0, hidden: 0, sick: 0 };
  for (const p of here) {
    c.hidden += p.infected;
    c.sick += p.ill.length;
    if (!isOpen(p)) continue;
    c.healthy += healthyOf(p);
    for (const i of p.ill) c.spreaders += INFECTION.sickContagion * (i.confirmed ? INFECTION.isolatedContagion : 1);
    c.spreaders += p.infected;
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
  if (isOpen(p)) bite(w, p, Math.round(healthyOf(p) * INFECTION.housemateBite * cureMod(w, 'housemateBite')));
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
