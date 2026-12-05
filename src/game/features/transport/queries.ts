import type { World } from '../../core/world.ts';
import type { District } from '../city/types.ts';
import type { Line } from './types.ts';

/** The stations and bus stops in a district where people come in from outside. */
export const linesInto = (w: World, d: District): Line[] => w.transport.lines.filter((l) => l.district === d.id);
