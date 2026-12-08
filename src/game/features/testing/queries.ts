import type { World } from '../../core/world.ts';
import type { District } from '../city/types.ts';
import { TESTING } from './config.ts';
import { isTesting } from '../measures/queries.ts';

const testing = isTesting;

/** How much of the spread between two neighbouring districts gets past their border booths. */
export function borderFactor(w: World, a: District, b: District): number {
  return (testing(w, a.id) ? TESTING.boothCut : 1) * (testing(w, b.id) ? TESTING.boothCut : 1);
}

/** Whether a building is a working test centre. */
export function isTestCentre(w: World, kind: 'home' | 'shelter', id: number): boolean {
  return w.testing.byDistrict.some((t, d) => testing(w, d) && t.centre?.kind === kind && t.centre.id === id);
}

/** Booths standing now, on the roads out of districts being tested. */
export const activeBooths = (w: World) => w.testing.byDistrict.flatMap((t, d) => (testing(w, d) ? t.booths : []));
