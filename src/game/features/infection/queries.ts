import type { World } from '../../core/world.ts';
import { homesIn, peopleIn } from '../city/queries.ts';
import type { District } from '../city/types.ts';
import { liveZombies } from '../zombies/api.ts';
import { INFECTION } from './config.ts';

/** The true share of a district's people infected: what testing would find. */
export function trueInfection(w: World, d: District): number {
  const p = peopleIn(w, d);
  return (p.infected + p.sick) / Math.max(1, p.healthy + p.infected + p.sick);
}

/**
 * What the response knows about a district: the confirmed sick there now and those only unwell,
 * everyone who has turned, the cases testing found, and the last test if it is recent.
 */
export function reported(w: World, d: District): { sick: number; unwell: number; turned: number; cases: number; share: number | null } {
  const s = w.infection.byDistrict[d.id];
  const fresh = s.measuredAt >= 0 && w.t - s.measuredAt <= INFECTION.measurementSeconds;
  const p = peopleIn(w, d);
  return { sick: p.confirmed, unwell: p.sick - p.confirmed + homesIn(w, d).reduce((n, h) => n + (h.breached ? 0 : h.suspect), 0), turned: s.turned, cases: p.confirmed + s.turned + s.found, share: fresh ? s.measured : null };
}

/**
 * Tested clean, with nobody sick and none of the dead about: nothing known or hidden left to
 * contain.
 */
export function isClear(w: World, d: District): boolean {
  const r = reported(w, d);
  if (r.share === null || r.share > 0) return false;
  return !liveZombies(w).some((z) => {
    const cell = w.grid.cellAt(z.x, z.y);
    return cell >= 0 && w.city.districtOf[cell] === d.id;
  });
}
