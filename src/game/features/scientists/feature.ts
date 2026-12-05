import type { Feature } from '../../core/feature.ts';
import { distance, walkPath } from '../../core/movement.ts';
import { findPath } from '../../core/pathfind.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import type { Home } from '../city/types.ts';
import { spendAuthority } from '../measures/api.ts';
import { SCIENTISTS } from './config.ts';
import type { Scientist } from './types.ts';

/**
 * Fieldwork: scientists walk from the nearest hospital to a sick household, take samples, and walk
 * them back for the labs. On foot, through streets the dead may be in.
 */
export const scientists: Feature = {
  name: 'scientists',
  init(w) {
    w.scientists = { list: [], delivered: 0, lost: 0 };
  },
  tick(w, dt) {
    const st = w.scientists;
    for (const s of st.list) {
      if (w.zombies.hash.nearest(s.x, s.y, SCIENTISTS.caughtM, (z) => !z.dead)) {
        s.dead = true;
        st.lost++;
        w.say('scientist', 'danger', `A scientist was caught by the dead ${w.places.describe(s.x, s.y)}`, s);
        continue;
      }
      if (s.phase === 'sampling') {
        if (w.t >= s.until) setOff(w, s, s.base, 'back');
        continue;
      }
      const before = { x: s.x, y: s.y };
      const done = walkPath(w.grid, s, SCIENTISTS.speed * dt);
      if (s.x !== before.x || s.y !== before.y) s.heading = Math.atan2(s.y - before.y, s.x - before.x);
      if (!done) continue;
      if (s.phase === 'out') sample(w, s);
      else deliver(w, s);
    }
    st.list = st.list.filter((s) => !s.dead);
  },
};

function sample(w: World, s: Scientist): void {
  const h = w.city.homes[s.home];
  s.samples = Math.min(SCIENTISTS.maxSamples, h.ill.length * SCIENTISTS.perSick + (h.infected > 0 ? SCIENTISTS.fromHidden : 0));
  s.phase = 'sampling';
  s.until = w.t + SCIENTISTS.sampleSeconds;
}

function deliver(w: World, s: Scientist): void {
  s.dead = true;
  w.cure.samples += s.samples;
  w.scientists.delivered += s.samples;
  w.say('scientist', s.samples > 0 ? 'good' : 'info', s.samples > 0 ? `A scientist brought back ${s.samples} samples for the labs` : 'A scientist came back empty-handed: nobody there was ill', s);
}

function setOff(w: World, s: Scientist, to: Point, phase: Scientist['phase']): boolean {
  const goal = w.grid.nearestOpen(w.grid.cellAt(to.x, to.y), 10);
  s.path = goal >= 0 ? findPath(w.grid, w.grid.cellAt(s.x, s.y), goal) : null;
  s.pathAt = 0;
  s.phase = phase;
  return s.path !== null;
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
    w.say('scientist', 'warn', 'That home has been broken into: nobody is left to sample');
    return false;
  }
  if (w.scientists.list.some((s) => s.home === h.id)) {
    w.say('scientist', 'warn', 'A scientist is already on the way there');
    return false;
  }
  const base = baseFor(w, h);
  const door = h.doors[0];
  const s: Scientist = { id: w.newId(), x: base.x, y: base.y, dead: false, home: h.id, base, path: null, pathAt: 0, heading: 0, phase: 'out', until: 0, samples: 0 };
  if (!setOff(w, s, { x: w.grid.centreX(door), y: w.grid.centreY(door) }, 'out')) {
    w.say('scientist', 'warn', 'No way through the streets to that home');
    return false;
  }
  if (!spendAuthority(w, SCIENTISTS.cost, 'A scientist')) return false;
  w.scientists.list.push(s);
  w.say('scientist', 'info', `A scientist is on the way ${w.places.describe(h.x, h.y)}`, h, h.district);
  return true;
}
