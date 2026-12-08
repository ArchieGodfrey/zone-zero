import type { World } from '../../core/world.ts';
import { ARMY, SQUADS } from './config.ts';
import type { UnlockId } from './types.ts';

export const isUnlocked = (w: World, id: UnlockId) => w.squads.unlocked.includes(id);

/** Squads the army has been given: the first three, one for each tier of unlocks reached, and any bought. */
export const armySize = (w: World) =>
  ARMY.startSquads + ARMY.tiers.slice(1).filter((_, k) => tierOpen(w, k + 1)).length + w.squads.unlocked.filter((u) => u === 'extraSquad').length;

/** Squads the army still has: all it was given, less those lost. */
export const maxSquads = (w: World) => armySize(w) - w.squads.lost;

export const squadsInField = (w: World) => w.squads.list.filter((s) => !s.dead).length;

/** Squads at the command post, ready to send. */
export const squadsReady = (w: World) => Math.max(0, maxSquads(w) - squadsInField(w) - w.squads.recovering.length);

/** Health a squad has when well, by what the army has unlocked. */
export const fullHp = (w: World) => SQUADS.hp * (isUnlocked(w, 'armour') ? ARMY.armourHp : 1);

/** Whether a squad can be sent; if not, says why. */
export function squadToSend(w: World): boolean {
  if (squadsReady(w) > 0) return true;
  w.note('squad', maxSquads(w) <= 0 ? 'The army has no squads left' : `All ${maxSquads(w)} squads are out: stand one down, or unlock another`);
  return false;
}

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
