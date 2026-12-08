import type { World } from '../../core/world.ts';
import { cityPeople } from '../city/queries.ts';

/** Everyone the city has held: the people who lived there, and those who have come in since. */
export const everyone = (w: World) => w.city.startPopulation + w.transport.arrived - w.transport.departed;

/** The share of the city's people lost for good: turned or dead. The infected can still be saved. */
export function lostShare(w: World): number {
  const p = cityPeople(w);
  return Math.max(0, 1 - (p.healthy + p.infected + p.sick) / Math.max(1, everyone(w)));
}
