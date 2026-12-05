import type { World } from '../../core/world.ts';
import { cityPeople } from '../city/queries.ts';

/** The share of the city's people no longer healthy: infected, turned or dead. */
export function lostShare(w: World): number {
  return 1 - cityPeople(w).healthy / Math.max(1, w.city.startPopulation);
}
