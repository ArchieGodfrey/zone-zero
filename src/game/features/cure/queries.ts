import type { World } from '../../core/world.ts';
import type { District, Shelter } from '../city/types.ts';
import { trueInfection } from '../infection/queries.ts';
import { CURE } from './config.ts';

export const isCured = (w: World, d: District) => w.cure.cured[d.id] === true;

/** The hospitals working on the cure: those still standing in a district under control. */
export function labs(w: World): Shelter[] {
  return w.city.shelters.filter((s) => s.kind === 'hospital' && !s.overrun && trueInfection(w, w.city.districts[s.district]) < CURE.controlBelow);
}

export const researchRate = (w: World) => CURE.base + labs(w).length * CURE.perHospital;

export const fundingCost = (w: World) => CURE.fund.cost + CURE.fund.costStep * w.cure.funded;
