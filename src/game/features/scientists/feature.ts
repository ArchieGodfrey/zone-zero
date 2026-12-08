import type { Feature } from '../../core/feature.ts';
import { distance, followRoute } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { confirmedIn, isKnownCase } from '../city/queries.ts';
import { CURE } from '../cure/config.ts';
import type { Home } from '../city/types.ts';
import { cureMod } from '../cure/queries.ts';
import { ARMY, SQUADS } from '../squads/config.ts';
import { isUnlocked } from '../squads/queries.ts';
import { damageZombie } from '../zombies/api.ts';
import type { Zombie } from '../zombies/types.ts';
import { driveTo } from '../transport/api.ts';
import { SCIENTISTS } from './config.ts';
import { awaitingAction, scientistFor, scientistsReady, wasSampled } from './queries.ts';
import type { Diagnosis, Scientist } from './types.ts';

/**
 * Fieldwork: scientists drive from the nearest hospital to sick households, go in to take samples,
 * and drive them back for the labs. Safe in the ambulance, and inside unless the dead break in while
 * they are there.
 */
export const scientists: Feature = {
  name: 'scientists',
  init(w) {
    w.scientists = { list: [], recovering: [], ready: {}, hired: 0, delivered: 0, lost: 0, sampled: new Set(), testing: [] };
    hire(w);
  },
  tick(w, dt) {
    const st = w.scientists;
    hire(w);
    for (const key of Object.keys(st.ready)) {
      const id = Number(key);
      const s = id >= 0 ? w.city.shelters[id] : null;
      if (!s?.overrun || st.ready[id] === 0) continue;
      const n = st.ready[id];
      st.ready[id] = 0;
      st.lost += n;
      w.say('scientist', 'danger', `${n === 1 ? 'A scientist was' : `${n} scientists were`} lost when ${s.name} was overrun`, s, s.district);
    }
    const escorted = isUnlocked(w, 'escorts');
    for (const s of st.list) {
      if (escorted) guard(w, s, dt);
      if (s.phase === 'sampling') {
        // Inside, they are safe from the street, but not from a break-in.
        if (w.city.homes[s.stops[s.stop]].breached) {
          // Hurt, they get out and back to the hospital with what they have; hurt again before they heal, they die.
          s.hp -= SCIENTISTS.breakInDamage * (escorted ? 0.5 : 1);
          if (s.hp > 0) {
            w.say('scientist', 'warn', `The dead broke in on a scientist ${w.places.describe(s.x, s.y)}: ${escorted ? 'their escort got them out' : 'they got out, hurt'}, back to the hospital`, s);
            s.stops = s.stops.slice(0, s.stop + 1);
            next(w, s);
            continue;
          }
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
    // Rested and well: ready to go out again from where they rested.
    for (const r of st.recovering) if (w.t >= r.until) st.ready[r.lab] = (st.ready[r.lab] ?? 0) + 1;
    st.recovering = st.recovering.filter((r) => w.t < r.until);
    if (Math.floor(w.t) !== Math.floor(w.t - dt)) fieldProtocol(w);
    for (const d of st.testing) if (w.t >= d.until) result(w, d);
    st.testing = st.testing.filter((d) => w.t < d.until);
  },
};

/** Field protocol, once research is far enough on: a free scientist goes out to the nearest new report by themselves, one a second. */
function fieldProtocol(w: World): void {
  if (w.cure.research < CURE.fieldProtocolAt || scientistsReady(w) === 0) return;
  const h = w.city.homes.find((x) => awaitingAction(w, x) && !isKnownCase(x));
  if (h) sendScientist(w, h);
}

/** An escort shoots the nearest of the dead within range of the scientist they guard. */
function guard(w: World, s: Scientist, dt: number): void {
  s.escortCooldown -= dt;
  if (s.escortCooldown > 0) return;
  let target: Zombie | undefined;
  let best: number = SQUADS.range;
  for (const z of w.zombies.list) {
    if (z.dead) continue;
    const d = distance(z, s);
    if (d < best) {
      best = d;
      target = z;
    }
  }
  if (!target) return;
  s.escortCooldown = SQUADS.fireSeconds;
  w.squads.shots.push({ x0: s.x, y0: s.y, x1: target.x, y1: target.y, t: w.t });
  if (w.rng.next() < (isUnlocked(w, 'marksmen') ? ARMY.marksmanAccuracy : SQUADS.accuracy)) damageZombie(w, target, 1);
}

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

/** Back at the hospital: each home's samples join the queue to be tested there, and the scientist is free again. */
function deliver(w: World, s: Scientist): void {
  s.dead = true;
  const st = w.scientists;
  const home = s.lab >= 0 && w.city.shelters[s.lab].overrun ? baseFor(w, s).lab : s.lab;
  if (s.hp < SCIENTISTS.hp) st.recovering.push({ lab: home, until: w.t + (SCIENTISTS.hp - s.hp) * SCIENTISTS.healSecondsPerHp });
  else st.ready[home] = (st.ready[home] ?? 0) + 1;
  let free = Math.max(w.t, ...st.testing.filter((d) => d.lab === s.lab).map((d) => d.until));
  for (const t of s.taken) {
    const takes = SCIENTISTS.testSeconds * cureMod(w, 'diagnosis');
    st.testing.push({ ...t, lab: s.lab, x: s.base.x, y: s.base.y, from: free, until: free + takes });
    free += takes;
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

/**
 * The scientists the city has: one for every two districts (twice that with More scientists), shared
 * out between the hospitals, the biggest first; the command post keeps them if there is no hospital.
 */
function hire(w: World): void {
  const st = w.scientists;
  const want = Math.max(1, Math.floor(w.city.districts.length / SCIENTISTS.districtsPerScientist)) * cureMod(w, 'scientists');
  if (st.hired >= want) return;
  const hospitals = w.city.shelters.filter((s) => s.kind === 'hospital' && !s.overrun).sort((a, b) => b.capacity - a.capacity);
  const first = st.hired === 0;
  for (let k = 0; st.hired < want; k++, st.hired++) {
    const at = hospitals.length ? hospitals[k % hospitals.length].id : -1;
    st.ready[at] = (st.ready[at] ?? 0) + 1;
  }
  if (!first) w.say('scientist', 'good', `More scientists have joined: ${want} in all, shared between the hospitals`);
}

/** The nearest hospital still standing, and its door; failing that the command post (lab -1). With `staffed`, only one with a scientist ready. */
export function baseFor(w: World, to: Point, staffed = false): { at: Point; lab: number } {
  const ready = (id: number) => !staffed || (w.scientists.ready[id] ?? 0) > 0;
  let best = { at: { ...w.city.hq } as Point, lab: -1 };
  let bestD = Infinity;
  for (const s of w.city.shelters) {
    if (s.kind !== 'hospital' || s.overrun || !ready(s.id)) continue;
    const d = distance(s, to);
    if (d < bestD) {
      bestD = d;
      best = { at: { x: w.grid.centreX(s.doors[0]), y: w.grid.centreY(s.doors[0]) }, lab: s.id };
    }
  }
  return best;
}

/**
 * Sends a scientist from the nearest hospital with one free; or, given one already out, re-routes
 * them there next, the calls they had left dropped (to be queued again).
 */
export function sendScientist(w: World, h: Home, using?: Scientist): boolean {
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
  if (using) {
    // Calls already made stay on the list; the one in hand, if sampling, is finished first.
    const done = using.stop + (using.phase === 'sampling' ? 1 : 0);
    using.stops = [...using.stops.slice(0, done), h.id];
    using.stop = done;
    using.sentAt = w.t;
    if (!setOff(w, using, doorOf(w, h), 'out')) return false;
    w.note('scientist', `A scientist has been re-routed ${w.places.describe(h.x, h.y)}`, h, h.district);
    return true;
  }
  if (scientistsReady(w) === 0) {
    w.note('scientist', 'Every scientist is out: wait for one to come back');
    return false;
  }
  const { at: base, lab } = baseFor(w, h, true);
  const s: Scientist = { id: w.newId(), x: base.x, y: base.y, dead: false, stops: [h.id], stop: 0, base, route: null, at: 1, heading: 0, phase: 'out', from: 0, until: 0, samples: 0, lab, taken: [], escortCooldown: 0, sentAt: w.t, hp: SCIENTISTS.hp };
  if (!setOff(w, s, doorOf(w, h), 'out')) {
    w.note('scientist', 'No way through the streets to that home');
    return false;
  }
  w.scientists.ready[lab]--;
  w.scientists.list.push(s);
  w.note('scientist', `A scientist is on the way ${w.places.describe(h.x, h.y)}`, h, h.district);
  return true;
}

/** Adds a home to a scientist's rounds: more samples, back later. */
export function addStop(w: World, id: number, h: Home): boolean {
  const s = w.scientists.list.find((x) => x.id === id && !x.dead);
  if (!s || s.phase === 'back' || h.breached || scientistFor(w, h) || wasSampled(w, h) || confirmedIn(h) > 0) return false;
  s.stops.push(h.id);
  w.note('scientist', `The scientist will call ${w.places.describe(h.x, h.y)} too`, h, h.district);
  return true;
}
