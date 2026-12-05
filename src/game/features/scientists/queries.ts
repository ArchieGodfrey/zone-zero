import type { World } from '../../core/world.ts';
import type { Home } from '../city/types.ts';

/** A sick home nobody has acted on yet: no scientist on the way, no squad sent to clear it. */
export function awaitingAction(w: World, h: Home): boolean {
  if (h.breached || h.ill.length === 0) return false;
  return !w.scientists.list.some((s) => !s.dead && s.home === h.id) && !w.squads.list.some((s) => !s.dead && s.clear === h.id);
}
