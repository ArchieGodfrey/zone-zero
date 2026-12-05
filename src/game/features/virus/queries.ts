import type { World } from '../../core/world.ts';
import { VIRUS } from './config.ts';
import type { ModId } from './types.ts';

/** The combined multiplier the virus's traits put on something (1 when none touch it). */
export function virusMod(w: World, id: ModId): number {
  let m = 1;
  for (const t of w.virus.traits) m *= (VIRUS.traits[t].mods as Partial<Record<ModId, number>>)[id] ?? 1;
  return m;
}

/** How close the next mutation is, 0 to 1. */
export const mutationProgress = (w: World) => Math.min(1, w.virus.points / w.virus.nextAt);
