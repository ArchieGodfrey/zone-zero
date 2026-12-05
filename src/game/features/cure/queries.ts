import type { World } from '../../core/world.ts';
import type { District, Shelter } from '../city/types.ts';
import { trueInfection } from '../infection/queries.ts';
import { CURE } from './config.ts';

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

export const fundingCost = (w: World) => CURE.fund.cost + CURE.fund.costStep * w.cure.funded;

/** Whether the labs have studied enough to say when each sick person will turn. */
export const knowsTurning = (w: World) => w.cure.studied >= CURE.knowTurningAfter;
