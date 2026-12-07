import type { World } from '../../core/world.ts';
import type { Home } from '../city/types.ts';
import type { Scientist } from './types.ts';

/** The scientist calling at a home, if one is due there and has not been yet. */
export const scientistFor = (w: World, h: Home): Scientist | undefined =>
  w.scientists.list.find((s) => !s.dead && s.phase !== 'back' && s.stops.indexOf(h.id) >= s.stop);

/** A scientist still on their rounds in a district, who could call at one more home there. */
export const scientistNearby = (w: World, h: Home): Scientist | undefined =>
  w.scientists.list.find((s) => !s.dead && s.phase !== 'back' && s.stops.some((id) => w.city.homes[id].district === h.district));

export const wasSampled = (w: World, h: Home): boolean => w.scientists.sampled.has(h.id);

/** A sick home nobody has acted on yet: no scientist due or been, no squad sent to clear it. */
export function awaitingAction(w: World, h: Home): boolean {
  if (h.breached || h.ill.length === 0 || wasSampled(w, h)) return false;
  return !scientistFor(w, h) && !w.squads.list.some((s) => !s.dead && s.clear === h.id);
}
