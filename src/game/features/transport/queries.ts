import type { World } from '../../core/world.ts';
import type { District } from '../city/types.ts';
import type { Line } from './types.ts';

/** The stations and bus stops in a district where people come in from outside. */
export const linesInto = (w: World, d: District): Line[] => w.transport.lines.filter((l) => l.district === d.id);

/** People from a district still out on foot, or driving to or from it: who a quarantine waits for. */
export const outAndAbout = (w: World, d: District): number =>
  w.transport.walkers.filter((c) => c.district === d.id).length + w.transport.vehicles.filter((v) => v.kind === 'car' && !v.breakout && (v.from === d.id || v.to === d.id)).length;
