import type { World } from '../../core/world.ts';
import { headcount } from '../city/queries.ts';
import type { Home } from '../city/types.ts';
import { MEASURES } from './config.ts';

/** Pays for something out of authority, or says why not. */
export function spendAuthority(w: World, amount: number, what: string): boolean {
  if (w.measures.authority < amount) {
    w.note('measure', `${what} needs ${Math.ceil(amount)} authority`);
    return false;
  }
  w.measures.authority -= amount;
  return true;
}

/** A squad clears a home: everyone inside is killed, whatever they were, and trust in the district falls hard. */
export function clearHome(w: World, h: Home): void {
  const people = headcount(h);
  h.residents = 0;
  h.infected = 0;
  h.ill = [];
  h.traced = false;
  w.measures.struck += people;
  const d = w.city.districts[h.district];
  const m = w.measures.byDistrict[d.id];
  m.trust = Math.max(0, m.trust - MEASURES.terminate.trust);
  w.note('measure', `A squad cleared a home ${w.places.describe(h.x, h.y)}: ${people} people dead. ${d.name} will not forget it.`, h, d.id);
}
