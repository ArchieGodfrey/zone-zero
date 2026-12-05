import type { World } from '../../core/world.ts';
import { peopleIn } from '../city/queries.ts';
import type { District } from '../city/types.ts';
import { INFECTION } from './config.ts';

/** The true share of a district's people infected: what testing would find. */
export function trueInfection(w: World, d: District): number {
  const p = peopleIn(w, d);
  return (p.infected + p.sick) / Math.max(1, p.healthy + p.infected + p.sick);
}

/**
 * What the response knows about a district: the sick there now, everyone who has turned, the
 * cases testing found, and the last test if it is recent.
 */
export function reported(w: World, d: District): { sick: number; turned: number; cases: number; share: number | null } {
  const s = w.infection.byDistrict[d.id];
  const fresh = s.measuredAt >= 0 && w.t - s.measuredAt <= INFECTION.measurementSeconds;
  const sick = peopleIn(w, d).sick;
  return { sick, turned: s.turned, cases: sick + s.turned + s.found, share: fresh ? s.measured : null };
}
