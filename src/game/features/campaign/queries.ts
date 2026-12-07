import type { World } from '../../core/world.ts';
import { cityPeople } from '../city/queries.ts';

/** Everyone the city has held: the people who lived there, and those who have come in since. */
export const everyone = (w: World) => w.city.startPopulation + w.transport.arrived - w.transport.departed;

/** The share of the city's people no longer healthy: infected, turned or dead. */
export function lostShare(w: World): number {
  return Math.max(0, 1 - cityPeople(w).healthy / Math.max(1, everyone(w)));
}
