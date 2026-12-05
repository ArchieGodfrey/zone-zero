import type { World } from '../../core/world.ts';
import type { District } from '../city/types.ts';
import { MEASURES } from './config.ts';

export const measuresOf = (w: World, d: District) => w.measures.byDistrict[d.id];
export const trustOf = (w: World, d: District) => w.measures.byDistrict[d.id].trust;

/** How much contact there is inside a district, against normal life: a curfew cuts it, as far as people keep to it. */
export function contactFactor(w: World, d: District): number {
  const m = w.measures.byDistrict[d.id];
  const hygiene = w.measures.city.hygiene ? 1 - MEASURES.city.hygiene.cut * m.trust : 1;
  return hygiene * (m.curfew ? 1 - MEASURES.curfewCut * m.trust : 1);
}

/** How much of the spread across a district's borders gets through: checkpoints cut it. */
export function borderFactor(w: World, d: District): number {
  const m = w.measures.byDistrict[d.id];
  return m.checkpoints ? 1 - MEASURES.checkpointCut * m.trust : 1;
}

/** A quarantine holds while people trust it; below the unrest line, they slip through. */
export function isSealed(w: World, d: District): boolean {
  const m = w.measures.byDistrict[d.id];
  return m.quarantine && m.trust >= MEASURES.unrestBelow;
}

export function averageTrust(w: World): number {
  const all = w.measures.byDistrict;
  return all.length ? all.reduce((n, m) => n + m.trust, 0) / all.length : 1;
}
