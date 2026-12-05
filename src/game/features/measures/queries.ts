import type { World } from '../../core/world.ts';
import type { District } from '../city/types.ts';
import { MEASURES } from './config.ts';
import type { MeasureId } from './types.ts';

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
  return m.quarantine && m.sealedAt !== null && m.trust >= MEASURES.unrestBelow;
}

/** A quarantine is ordered but people are still on their way home: the border is not yet closed. */
export function isQuarantining(w: World, d: District): boolean {
  const m = w.measures.byDistrict[d.id];
  return m.quarantine && m.sealedAt === null;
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

const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];

/** Trust a district loses each second to its standing measures, as they are or with `flip` switched the other way. */
export function trustDrain(w: World, d: District, flip?: MeasureId): number {
  const m = w.measures.byDistrict[d.id];
  return STANDING.reduce((n, id) => n + ((id === flip ? !m[id] : m[id]) ? MEASURES.standing[id].trust : 0), 0);
}
