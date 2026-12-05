import type { World } from '../../core/world.ts';
import { peopleIn } from '../city/queries.ts';
import type { District } from '../city/types.ts';
import { INFECTION } from './config.ts';

/** The true share of a district's people infected: what testing would find. */
export function trueInfection(w: World, d: District): number {
  const p = peopleIn(w, d);
  return p.infected / Math.max(1, p.healthy + p.infected);
}

/** What the response knows about a district: turned and found cases, and the last test if it is recent. */
export function reported(w: World, d: District): { cases: number; share: number | null } {
  const s = w.infection.byDistrict[d.id];
  const fresh = s.measuredAt >= 0 && w.t - s.measuredAt <= INFECTION.measurementSeconds;
  return { cases: s.turned + s.found, share: fresh ? s.measured : null };
}
