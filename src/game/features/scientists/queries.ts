import type { World } from '../../core/world.ts';
import { confirmedIn, isKnownCase } from '../city/queries.ts';
import type { Home } from '../city/types.ts';
import { wardTeamFor } from '../wards/queries.ts';
import type { Scientist } from './types.ts';

/** The scientist calling at a home, if one is due there and has not been yet. */
export const scientistFor = (w: World, h: Home): Scientist | undefined =>
  w.scientists.list.find((s) => !s.dead && s.phase !== 'back' && s.stops.indexOf(h.id) >= s.stop);

/** A scientist still on their rounds in a district, who could call at one more home there. */
export const scientistNearby = (w: World, h: Home): Scientist | undefined =>
  w.scientists.list.find((s) => !s.dead && s.phase !== 'back' && s.stops.some((id) => w.city.homes[id].district === h.district));

export const wasSampled = (w: World, h: Home): boolean => w.scientists.sampled.has(h.id);

/**
 * A home that wants something from you: confirmed sick nobody has sent a team for, or people unwell
 * with something untested and no scientist due or samples being tested.
 */
export function awaitingAction(w: World, h: Home): boolean {
  if (h.breached) return false;
  if (wardTeamFor(w, h) || w.squads.list.some((s) => !s.dead && s.clear === h.id)) return false;
  // A job for it waiting in the queue has been asked for already.
  if (w.dispatch?.queue.some((q) => 'home' in q.job && q.job.home === h.id)) return false;
  if (isKnownCase(h)) return true;
  if (h.ill.length === 0 && h.suspect === 0) return false;
  return !wasSampled(w, h) && !scientistFor(w, h);
}

/** Showing symptoms nobody has confirmed: the sick untested, and those with something else. */
export const unwellIn = (h: Home): number => h.ill.length - confirmedIn(h) + h.suspect;

/** Scientists at the hospitals, free to send. */
export const scientistsReady = (w: World): number => Object.values(w.scientists.ready).reduce((a, b) => a + b, 0);

/** Every scientist the city still has, out or in. */
export const scientistsLeft = (w: World): number => w.scientists.hired - w.scientists.lost;
