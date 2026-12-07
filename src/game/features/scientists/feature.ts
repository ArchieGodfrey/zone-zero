import type { Feature } from '../../core/feature.ts';
import { distance, followRoute } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import type { Home } from '../city/types.ts';
import { spendAuthority } from '../measures/api.ts';
import { driveTo } from '../transport/api.ts';
import { SCIENTISTS } from './config.ts';
import { scientistFor, wasSampled } from './queries.ts';
import type { Scientist } from './types.ts';

/**
 * Fieldwork: scientists drive from the nearest hospital to sick households, go in to take samples,
 * and drive them back for the labs. Safe in the ambulance, and inside unless the dead break in while
 * they are there.
 */
export const scientists: Feature = {
  name: 'scientists',
  init(w) {
    w.scientists = { list: [], delivered: 0, lost: 0, sampled: new Set() };
  },
  tick(w, dt) {
    const st = w.scientists;
    for (const s of st.list) {
      if (s.phase === 'sampling') {
        // Inside, they are safe from the street, but not from a break-in.
        if (w.city.homes[s.stops[s.stop]].breached) {
          s.dead = true;
          st.lost++;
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
  },
};

function sample(w: World, s: Scientist): void {
  const h = w.city.homes[s.stops[s.stop]];
  const here = h.breached ? 0 : h.ill.length * SCIENTISTS.perSick + (h.infected > 0 ? SCIENTISTS.fromHidden : 0);
  s.samples += Math.min(SCIENTISTS.maxSamples, here);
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

function deliver(w: World, s: Scientist): void {
  s.dead = true;
  w.cure.samples += s.samples;
  w.scientists.delivered += s.samples;
  w.note('scientist', s.samples > 0 ? `A scientist brought back ${s.samples} samples for the labs` : 'A scientist came back empty-handed: nobody there was ill', s);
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

/** The nearest hospital still standing, or failing that the command post. */
export function baseFor(w: World, to: Point): Point {
  let best: Point = w.city.hq;
  let bestD = Infinity;
  for (const s of w.city.shelters) {
    if (s.kind !== 'hospital' || s.overrun) continue;
    const d = distance(s, to);
    if (d < bestD) {
      bestD = d;
      best = { x: w.grid.centreX(s.doors[0]), y: w.grid.centreY(s.doors[0]) };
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
    w.note('scientist', 'A scientist has already taken samples there');
    return false;
  }
  const base = baseFor(w, h);
  const s: Scientist = { id: w.newId(), x: base.x, y: base.y, dead: false, stops: [h.id], stop: 0, base, route: null, at: 1, heading: 0, phase: 'out', from: 0, until: 0, samples: 0 };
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
  if (!s || s.phase === 'back' || h.breached || scientistFor(w, h) || wasSampled(w, h)) return false;
  if (!spendAuthority(w, SCIENTISTS.stopCost, 'Another stop')) return false;
  s.stops.push(h.id);
  w.note('scientist', `The scientist will call ${w.places.describe(h.x, h.y)} too`, h, h.district);
  return true;
}
