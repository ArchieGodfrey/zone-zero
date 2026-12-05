import { VIRUS } from './config.ts';
import { zombieClusters } from './hotspots.ts';
import { isHomeOccupied } from './homes.ts';
import { headline } from './narrative.ts';
import type { World } from './world.ts';

export type MutationId = 'runners' | 'pack' | 'stalkers' | 'brutes' | 'dormant' | 'nightborn' | 'nests' | 'swarms' | 'abominations';
export type Branch = 'spread' | 'aggression' | 'resilience';

export const MUTATIONS: Record<MutationId, { name: string; intel: string }> = {
  runners: { name: 'Runners', intel: 'some of the infected are now running at a sprint' },
  pack: { name: 'Pack hunters', intel: 'the infected are gathering into packs before they attack' },
  stalkers: { name: 'Stalkers', intel: 'some of the infected are hard to see: only squads up close, floodlit nests and thermal towers spot them' },
  brutes: { name: 'Brutes', intel: 'the infected are shrugging off gunshots' },
  dormant: { name: 'Long incubation', intel: 'carriers are taking far longer to turn' },
  nightborn: { name: 'Nightborn', intel: 'the infected are far more dangerous after dark' },
  nests: { name: 'Nesting', intel: 'more nests are breaking out each night' },
  swarms: { name: 'Swarming', intel: 'the nightly waves are larger' },
  abominations: { name: 'Abominations', intel: 'some of the infected have grown huge, and burst into runners when put down' },
};

/** The virus's tree: three branches of three, each trait costing more than the last. */
export const BRANCHES: Record<Branch, { name: string; traits: [MutationId, MutationId, MutationId] }> = {
  spread: { name: 'Spread', traits: ['dormant', 'nests', 'swarms'] },
  aggression: { name: 'Aggression', traits: ['runners', 'pack', 'nightborn'] },
  resilience: { name: 'Resilience', traits: ['brutes', 'stalkers', 'abominations'] },
};
export const BRANCH_IDS = Object.keys(BRANCHES) as Branch[];

/** The next trait the virus will buy in a branch, and what it costs; null once the branch is done. */
export function nextTrait(w: World, branch: Branch): { id: MutationId; cost: number } | null {
  const traits = BRANCHES[branch].traits;
  const k = traits.findIndex((id) => !w.mutations.includes(id));
  return k < 0 ? null : { id: traits[k], cost: VIRUS.traitCosts[k] };
}

/** The branch the virus is investing in: its favourite until that is done, then the cheapest left. */
export function investing(w: World): { branch: Branch; next: { id: MutationId; cost: number } } | null {
  const favourite = nextTrait(w, w.virus.favourite);
  if (favourite) return { branch: w.virus.favourite, next: favourite };
  let best: { branch: Branch; next: { id: MutationId; cost: number } } | null = null;
  for (const b of BRANCH_IDS) {
    const n = nextTrait(w, b);
    if (n && (!best || n.cost < best.next.cost)) best = { branch: b, next: n };
  }
  return best;
}

/** Every bite, break-in and turning feeds the virus; containing an outbreak starves it. */
export function evolve(w: World, points: number): void {
  w.virus.points = Math.max(0, w.virus.points + points);
}

/** At nightfall the virus buys its next trait, if it has earned enough. */
export function mutate(w: World): void {
  const plan = investing(w);
  if (!plan || w.virus.points < plan.next.cost) return;
  w.virus.points -= plan.next.cost;
  const next = plan.next.id;
  w.mutations.push(next);
  w.say('mutation', 'danger', `Lab report: the strain has mutated (${MUTATIONS[next].name}): ${MUTATIONS[next].intel}.`);
  headline(w, 'mutation', '');
}

/** What the lab can tell you: the next trait by name once research is under way, or a facility hospital is held. */
export const intelOnNext = (w: World) => w.mods.virusIntel || w.vaccineResearch >= VIRUS.intelAtResearch || w.shelters.some((s) => s.landmark === 'hospital' && s.secured && !s.overrun);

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
