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

const NDX = [1, -1, 0, 0];
const NDY = [0, 0, 1, -1];

/** The district's open perimeter: cells you could walk out of it from, or into it, on foot. */
export function barricadeCells(w: World, d: District): number[] {
  const { grid } = w;
  const of = w.city.districtOf;
  const out: number[] = [];
  for (let i = 0; i < of.length; i++) {
    if (of[i] !== d.id || grid.blocked[i] !== 0) continue;
    const x = i % grid.w;
    const y = Math.floor(i / grid.w);
    for (let k = 0; k < 4; k++) {
      const nx = x + NDX[k];
      const ny = y + NDY[k];
      if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
      const j = ny * grid.w + nx;
      if (of[j] !== d.id && grid.blocked[j] === 0) {
        out.push(i);
        break;
      }
    }
  }
  return out;
}

/** What barricading the district would cost: only the cells not already barricaded. */
export function barricadeCost(w: World, d: District): { cells: number; cost: number } {
  const cells = barricadeCells(w, d).filter((i) => w.grid.barricade[i] === 0).length;
  return { cells, cost: Math.ceil(cells * MEASURES.actions.fortify.perCell) };
}

/** Healthy people, and the hidden infection where no testing sorts it out, still waiting to go. */
export function evacueesLeft(w: World, d: District): number {
  const tested = w.measures.byDistrict[d.id].testing;
  let left = 0;
  for (const h of w.city.homes) {
    if (h.district !== d.id || h.breached) continue;
    left += h.residents + (tested ? 0 : h.infected);
  }
  return left;
}

const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];

/** Trust a district loses each second to its standing measures, as they are or with `flip` switched the other way. */
export function trustDrain(w: World, d: District, flip?: MeasureId): number {
  const m = w.measures.byDistrict[d.id];
  return STANDING.reduce((n, id) => n + ((id === flip ? !m[id] : m[id]) ? MEASURES.standing[id].trust : 0), 0);
}
