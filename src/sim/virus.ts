import { VIRUS } from './config.ts';
import { zombieClusters } from './hotspots.ts';
import { isHomeOccupied } from './homes.ts';
import { headline } from './narrative.ts';
import type { Rng } from './rng.ts';
import type { World } from './world.ts';

export type MutationId = 'runners' | 'pack' | 'stalkers' | 'brutes' | 'dormant' | 'nightborn';

export const MUTATIONS: Record<MutationId, { name: string; intel: string }> = {
  runners: { name: 'Runners', intel: 'some of the infected are now running at a sprint' },
  pack: { name: 'Pack hunters', intel: 'the infected are gathering into packs before they attack' },
  stalkers: { name: 'Stalkers', intel: 'the infected are avoiding anywhere they can be seen' },
  brutes: { name: 'Brutes', intel: 'the infected are shrugging off gunshots' },
  dormant: { name: 'Long incubation', intel: 'carriers are taking far longer to turn' },
  nightborn: { name: 'Nightborn', intel: 'the infected are far more dangerous after dark' },
};

/** The seeded order mutations will arrive in, one per nightfall. */
export function mutationOrder(rng: Rng): MutationId[] {
  const ids = Object.keys(MUTATIONS) as MutationId[];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

export function mutate(w: World): void {
  const next = w.mutationOrder[w.mutations.length];
  if (!next) return;
  w.mutations.push(next);
  w.say('mutation', 'danger', `Lab report: the strain has mutated (${MUTATIONS[next].name}): ${MUTATIONS[next].intel}.`);
  headline(w, 'mutation', '');
}

export const has = (w: World, id: MutationId) => w.mutations.includes(id);

/**
 * Rebuilds the lure map that aimless zombies follow. By night they roam toward occupied homes;
 * pack hunters first converge on each other; stalkers make for homes nobody is watching and
 * route around anything that can see them.
 */
export function updateLure(w: World, dt: number): void {
  w.lureTimer -= dt;
  if (w.lureTimer > 0 || w.lureField.busy) return;
  w.lureTimer = VIRUS.lureRefreshSeconds;
  const roaming = w.dark > 0.3;
  if (!roaming && !has(w, 'pack')) return;

  const stalkers = has(w, 'stalkers');
  const sources: number[] = [];
  if (has(w, 'pack')) {
    for (const c of zombieClusters(w)) {
      if (c.count >= 2 && c.count < VIRUS.packSize) sources.push(w.grid.cellAt(c.x, c.y));
    }
  }
  if (roaming) {
    for (const h of w.homes) {
      if (!isHomeOccupied(h)) continue;
      if (stalkers && w.visible[h.cell] === 1) continue;
      sources.push(...h.doors);
    }
  }
  w.lureField.begin(sources, Infinity, null, undefined, stalkers ? { cells: w.visible, cost: VIRUS.stalkerVisibleCost } : null);
}
