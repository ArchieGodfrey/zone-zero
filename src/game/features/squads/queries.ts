import type { World } from '../../core/world.ts';
import { ARMY } from './config.ts';
import type { UnlockId } from './types.ts';

/** Field experience to spend: one point for each of the dead put down. */
export const experience = (w: World) => w.zombies.killed - w.squads.experienceSpent;

export const isUnlocked = (w: World, id: UnlockId) => w.squads.unlocked.includes(id);

/** Squads that can be in the field at once. */
export const maxSquads = (w: World) => ARMY.startSquads + w.squads.unlocked.filter((u) => u === 'extraSquad').length;

export const squadsInField = (w: World) => w.squads.list.filter((s) => !s.dead).length;

/** What an unlock costs now: another squad costs more each time; the others once, or never again once taken. */
export function unlockCost(w: World, id: UnlockId): number | null {
  if (id !== 'extraSquad') return isUnlocked(w, id) ? null : ARMY.unlocks[id].cost;
  const taken = w.squads.unlocked.filter((u) => u === 'extraSquad').length;
  return ARMY.unlocks.extraSquad.cost + ARMY.unlocks.extraSquad.step * taken;
}

/** The tier an unlock sits in. */
export const tierOf = (id: UnlockId) => ARMY.tiers.findIndex((t) => (t as UnlockId[]).includes(id));

/** Whether a tier is open: the first always, each later one once anything in the tier before is taken. */
export const tierOpen = (w: World, tier: number) => tier === 0 || (ARMY.tiers[tier - 1] as UnlockId[]).some((id) => isUnlocked(w, id));
