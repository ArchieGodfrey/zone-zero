import type { World } from '../../core/world.ts';
import { ABILITIES } from './config.ts';
import type { AbilityId } from './types.ts';

/** Seconds until an ability can be used again (0 when ready). */
export const cooldownLeft = (w: World, id: AbilityId) => Math.max(0, w.abilities.readyAt[id] - w.t);

export function canUse(w: World, id: AbilityId, units = 1): { ok: boolean; why: string } {
  if (cooldownLeft(w, id) > 0) return { ok: false, why: `${ABILITIES[id].name} is ready in ${Math.ceil(cooldownLeft(w, id))} s` };
  if (w.measures.authority < ABILITIES[id].cost * units) return { ok: false, why: `${ABILITIES[id].name} needs ${ABILITIES[id].cost * units} authority` };
  return { ok: true, why: '' };
}

/** A siren sounding within earshot of a point, if any. */
export function sirenNear(w: World, x: number, y: number, radius: number) {
  return w.abilities.sirens.find((s) => s.until > w.t && Math.hypot(s.x - x, s.y - y) <= radius);
}
