import type { World } from '../../core/world.ts';
import type { District } from '../city/types.ts';
import { MEASURES } from './config.ts';

export const measuresOf = (w: World, d: District) => w.measures.byDistrict[d.id];
export const trustOf = (w: World, d: District) => w.measures.byDistrict[d.id].trust;

/** How much contact there is inside a district, against normal life: a curfew cuts it, as far as people keep to it. */
export function contactFactor(w: World, d: District): number {
  const m = w.measures.byDistrict[d.id];
  return m.curfew ? 1 - MEASURES.curfewCut * m.trust : 1;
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

/** Occupied homes a district could fortify, and what that would cost. */
export function fortifyCost(w: World, d: District): { homes: number; cost: number } {
  const homes = w.city.homes.filter((h) => h.district === d.id && !h.breached && h.residents + h.infected + h.ill.length > 0).length;
  return { homes, cost: Math.ceil(homes * MEASURES.actions.fortify.perHome) };
}
