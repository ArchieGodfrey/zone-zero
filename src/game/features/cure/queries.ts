import type { World } from '../../core/world.ts';
import type { District, Shelter } from '../city/types.ts';
import { trueInfection } from '../infection/queries.ts';
import { CURE } from './config.ts';
import type { CureModId } from './types.ts';

export const isCured = (w: World, d: District) => w.cure.cured[d.id] === true;

export const isLab = (w: World, s: Shelter) => w.cure.labs.includes(s.id);

/** Labs able to work now: standing, in a district under control. */
export function workingLabs(w: World): Shelter[] {
  return w.cure.labs.map((id) => w.city.shelters[id]).filter((s) => !s.overrun && trueInfection(w, w.city.districts[s.district]) < CURE.controlBelow);
}

/** Why a lab is not working, or null if it is. */
export function labStatus(w: World, s: Shelter): string | null {
  if (s.overrun) return 'Overrun';
  if (trueInfection(w, w.city.districts[s.district]) >= CURE.controlBelow) return 'Stopped: its district is out of control';
  if (w.cure.samples < 1) return 'Waiting for samples: test districts and put the dead down';
  return null;
}

/** What the next lab costs: nothing for the first. */
export const labCost = (w: World) => (w.cure.labs.length === 0 ? 0 : CURE.openLab.cost + CURE.openLab.step * (w.cure.labs.length - 1));

/** Whether the labs have studied enough to say when each sick person will turn. */
export const knowsTurning = (w: World) => w.cure.studied >= CURE.knowTurningAfter;

/** The first milestone research has passed without a breakthrough chosen, or -1. */
export function pendingMilestone(w: World): number {
  return CURE.milestones.findIndex((m, k) => w.cure.research >= m.at && w.cure.picks[k] === null);
}

/** The combined effect of the breakthroughs chosen on one thing; 1 when none touches it. */
export function cureMod(w: World, id: CureModId): number {
  let m = 1;
  for (const p of w.cure.picks) if (p) m *= (CURE.breakthroughs[p].mods as Partial<Record<CureModId, number>>)[id] ?? 1;
  return m;
}

/** The first samples identify the virus: until then there is nothing to test for. */
export function virusIdentified(w: World): boolean {
  return w.cure.announced;
}
