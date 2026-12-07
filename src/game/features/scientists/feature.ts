import type { Feature } from '../../core/feature.ts';
import { distance, followRoute } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { confirmedIn } from '../city/queries.ts';
import type { Home } from '../city/types.ts';
import { spendAuthority } from '../measures/api.ts';
import { driveTo } from '../transport/api.ts';
import { SCIENTISTS } from './config.ts';
import { scientistFor, wasSampled } from './queries.ts';
import type { Diagnosis, Scientist } from './types.ts';

/**
 * Fieldwork: scientists drive from the nearest hospital to sick households, go in to take samples,
 * and drive them back for the labs. Safe in the ambulance, and inside unless the dead break in while
 * they are there.
 */
export const scientists: Feature = {
  name: 'scientists',
  init(w) {
    w.scientists = { list: [], delivered: 0, lost: 0, sampled: new Set(), testing: [] };
  },
  tick(w, dt) {
    const st = w.scientists;
    for (const s of st.list) {
      if (s.phase === 'sampling') {
        // Inside, they are safe from the street, but not from a break-in.
        if (w.city.homes[s.stops[s.stop]].breached) {
          s.dead = true;
          st.lost++;
          for (const t of s.taken) st.sampled.delete(t.home);
          w.say('scientist', 'danger', `A scientist was caught by the dead taking samples ${w.places.describe(s.x, s.y)}`, s);
          continue;
        }
        if (w.t >= s.until) next(w, s);
        continue;
      }
      if (!followRoute(s, SCIENTISTS.driveSpeed * dt)) continue;
      if (s.phase === 'out') sample(w, s);
      else deliver(w, s);
    }
    st.list = st.list.filter((s) => !s.dead);
    for (const d of st.testing) if (w.t >= d.until) result(w, d);
    st.testing = st.testing.filter((d) => w.t < d.until);
  },
};

function sample(w: World, s: Scientist): void {
  const h = w.city.homes[s.stops[s.stop]];
  const here = h.breached ? 0 : Math.min(SCIENTISTS.maxSamples, h.ill.length * SCIENTISTS.perSick + (h.infected > 0 ? SCIENTISTS.fromHidden : 0));
  s.samples += here;
  s.taken.push({ home: h.id, samples: here, positive: here > 0 });
  w.scientists.sampled.add(h.id);
  s.phase = 'sampling';
  s.from = w.t;
  s.until = w.t + SCIENTISTS.sampleSeconds;
}

/** On to the next home on the list, or back to the hospital with what they have. */
function next(w: World, s: Scientist): void {
  s.stop++;
  if (s.stop < s.stops.length) setOff(w, s, doorOf(w, w.city.homes[s.stops[s.stop]]), 'out');
  else setOff(w, s, s.base, 'back');
}

/** Back at the hospital: each home's samples join the queue to be tested there. */
function deliver(w: World, s: Scientist): void {
  s.dead = true;
  const st = w.scientists;
  let free = Math.max(w.t, ...st.testing.filter((d) => d.lab === s.lab).map((d) => d.until));
  for (const t of s.taken) {
    st.testing.push({ ...t, lab: s.lab, x: s.base.x, y: s.base.y, from: free, until: free + SCIENTISTS.testSeconds });
    free += SCIENTISTS.testSeconds;
  }
  const n = s.taken.length;
  w.note('scientist', `A scientist is back with samples from ${n} ${n === 1 ? 'home' : 'homes'}: the hospital is testing them`, s);
}

/**
 * A test result. Positive: the sick there are confirmed and the samples go to the labs; anyone
 * carrying it unseen stays unseen until they fall sick. Negative: it was something else.
 */
function result(w: World, d: Diagnosis): void {
  const h = w.city.homes[d.home];
  w.scientists.sampled.delete(h.id);
  if (!d.positive) {
    h.suspect = 0;
    w.note('scientist', `All clear ${w.places.describe(h.x, h.y)}: it was something else`, h, h.district);
    return;
  }
  w.cure.samples += d.samples;
  w.scientists.delivered += d.samples;
  if (h.breached) return;
  for (const i of h.ill) i.confirmed = true;
  if (h.ill.length === 0) {
    w.note('scientist', `It is the virus ${w.places.describe(h.x, h.y)}, but nobody there is sick yet`, h, h.district);
    return;
  }
  w.say('scientist', 'danger', `Confirmed ${w.places.describe(h.x, h.y)}: it is the virus. Send a team to take them into quarantine.`, h, h.district);
}

const doorOf = (w: World, h: Home): Point => ({ x: w.grid.centreX(h.doors[0]), y: w.grid.centreY(h.doors[0]) });

/** Drives there by road; where the roads do not reach, across open ground, but always in the ambulance. */
function setOff(w: World, s: Scientist, to: Point, phase: Scientist['phase']): boolean {
  s.phase = phase;
  s.at = 1;
  s.route = driveTo(w, s, to) ?? offRoad(w, s, to);
  return s.route !== null;
}

function offRoad(w: World, from: Point, to: Point): Point[] | null {
  const start = w.grid.cellAt(from.x, from.y);
  const goal = w.grid.nearestOpen(w.grid.cellAt(to.x, to.y), 10);
  const cells = start >= 0 && goal >= 0 ? findPath(w.grid, start, goal, false) : null;
  if (!cells) return null;
  return [{ x: from.x, y: from.y }, ...cells.map((c) => ({ x: w.grid.centreX(c), y: w.grid.centreY(c) })), { x: to.x, y: to.y }];
}

/** The nearest hospital still standing, and its door; failing that the command post (lab -1). */
export function baseFor(w: World, to: Point): { at: Point; lab: number } {
  let best = { at: { ...w.city.hq } as Point, lab: -1 };
  let bestD = Infinity;
  for (const s of w.city.shelters) {
    if (s.kind !== 'hospital' || s.overrun) continue;
    const d = distance(s, to);
    if (d < bestD) {
      bestD = d;
      best = { at: { x: w.grid.centreX(s.doors[0]), y: w.grid.centreY(s.doors[0]) }, lab: s.id };
    }
  }
  return best;
}

export function sendScientist(w: World, h: Home): boolean {
  if (h.breached) {
    w.note('scientist', 'That home has been broken into: nobody is left to sample');
    return false;
  }
  if (scientistFor(w, h)) {
    w.note('scientist', 'A scientist is already on the way there');
    return false;
  }
  if (wasSampled(w, h)) {
    w.note('scientist', 'Samples from there are already being tested');
    return false;
  }
  if (confirmedIn(h) > 0) {
    w.note('scientist', 'Already confirmed there: send a team to take them into quarantine');
    return false;
  }
  const { at: base, lab } = baseFor(w, h);
  const s: Scientist = { id: w.newId(), x: base.x, y: base.y, dead: false, stops: [h.id], stop: 0, base, route: null, at: 1, heading: 0, phase: 'out', from: 0, until: 0, samples: 0, lab, taken: [] };
  if (!setOff(w, s, doorOf(w, h), 'out')) {
    w.note('scientist', 'No way through the streets to that home');
    return false;
  }
  if (!spendAuthority(w, SCIENTISTS.cost, 'A scientist')) return false;
  w.scientists.list.push(s);
  w.note('scientist', `A scientist is on the way ${w.places.describe(h.x, h.y)}`, h, h.district);
  return true;
}

/** Adds a home to a scientist's rounds: more samples, back later. */
export function addStop(w: World, id: number, h: Home): boolean {
  const s = w.scientists.list.find((x) => x.id === id && !x.dead);
  if (!s || s.phase === 'back' || h.breached || scientistFor(w, h) || wasSampled(w, h) || confirmedIn(h) > 0) return false;
  if (!spendAuthority(w, SCIENTISTS.stopCost, 'Another stop')) return false;
  s.stops.push(h.id);
  w.note('scientist', `The scientist will call ${w.places.describe(h.x, h.y)} too`, h, h.district);
  return true;
}
