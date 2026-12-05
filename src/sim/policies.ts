import { POLICY } from './config.ts';
import { maxHp } from './shelters.ts';
import { grant, type UnlockId } from './unlocks.ts';
import { heldWards } from './wards.ts';
import type { World } from './world.ts';

export type TreeId = 'martial' | 'health' | 'engineering' | 'comms';

interface Policy {
  name: string;
  effect: string;
  apply: (w: World) => void;
}

const unlock = (id: UnlockId) => (w: World) => grant(w, id, 'a policy');

/**
 * Four policy trees, bought with authority in order, each leaning towards a way to win. A tree's
 * later policies open as you hold more wards; finishing a tree adds its own bonus.
 */
export const POLICY_TREES: Record<TreeId, { name: string; leans: string; policies: [Policy, Policy, Policy, Policy]; finisher: Policy }> = {
  martial: {
    name: 'Martial law',
    leans: 'Eradication',
    policies: [
      { name: 'Curfew powers', effect: 'Unlocks the night curfew', apply: unlock('curfew') },
      { name: 'K9 units', effect: 'Unlocks K9 teams, which sniff out carriers', apply: unlock('k9') },
      { name: 'Conscription', effect: 'Squads cost 30% less', apply: (w) => (w.mods.squadCost *= 0.7) },
      { name: 'Live-fire drills', effect: 'Squads and guards hit 10% more often', apply: (w) => (w.mods.squadAccuracy = Math.min(0.3, w.mods.squadAccuracy + 0.1)) },
    ],
    finisher: { name: 'Iron fist', effect: 'Eradication counts from day 3', apply: (w) => (w.mods.eradicateEarlier += 1) },
  },
  health: {
    name: 'Public health',
    leans: 'The cure',
    policies: [
      { name: 'Mass testing', effect: 'Unlocks testing tents', apply: unlock('testingTent') },
      { name: 'Field medicine', effect: 'Unlocks field hospitals', apply: unlock('fieldHospital') },
      { name: 'Lab funding', effect: 'Research runs 50% faster', apply: (w) => (w.mods.research *= 1.5) },
      { name: 'Contact tracing', effect: 'Unlocks sealing homes with a carrier inside', apply: unlock('sealHome') },
    ],
    finisher: { name: 'Cure programme', effect: `The cure needs ${POLICY.cureSamplesSaved} fewer samples`, apply: (w) => (w.mods.samplesSaved += POLICY.cureSamplesSaved) },
  },
  engineering: {
    name: 'Civil engineering',
    leans: 'Holding out',
    policies: [
      { name: 'Reinforced barricades', effect: 'New barricades hold 50% longer', apply: (w) => (w.mods.barricadeHp *= 1.5) },
      { name: 'Fortified walls', effect: 'Unlocks fortified walls', apply: unlock('fortifiedWall') },
      { name: 'Prefabrication', effect: 'Structures cost 25% less', apply: (w) => (w.mods.structureCost *= 0.75) },
      {
        name: 'Hardened shelters',
        effect: 'Shelters have 50% more HP',
        apply: (w) => {
          w.mods.shelterHp *= 1.5;
          for (const s of w.shelters) if (s.active && !s.overrun) s.hp = maxHp(w, s);
        },
      },
    ],
    finisher: {
      name: 'Hold the line',
      effect: 'Defence upkeep halved, and the relief column comes a day sooner',
      apply: (w) => {
        w.mods.upkeep *= 0.5;
        w.mods.reliefEarlier += 1;
      },
    },
  },
  comms: {
    name: 'Communications',
    leans: 'Every route',
    policies: [
      { name: 'Public broadcasts', effect: 'Panic rises 25% less', apply: (w) => (w.mods.panicGain *= 0.75) },
      { name: 'Early warning', effect: "Tonight's wave is forecast at dawn", apply: (w) => (w.mods.earlyWarning = true) },
      { name: 'Lab briefings', effect: "The virus's next trait is always named", apply: (w) => (w.mods.virusIntel = true) },
      { name: 'Radio appeals', effect: 'Orders to the public cost half the authority', apply: (w) => (w.mods.orderCost *= 0.5) },
    ],
    finisher: { name: 'Open government', effect: 'Fear fades from every ward twice as fast', apply: (w) => (w.mods.wardCalm *= 2) },
  },
};

export const TREE_IDS = Object.keys(POLICY_TREES) as TreeId[];

/** How many of a tree's policies have been adopted (they go in order). */
export const adoptedIn = (w: World, tree: TreeId) => w.policies[tree];

/** Wards that must be held to adopt the k-th policy of a tree, capped by how many wards there are. */
export function wardsNeeded(w: World, k: number): number {
  return Math.min(POLICY.wardTiers[k], Math.max(1, Math.ceil(w.wards.length * POLICY.wardCapShare)));
}

export function canAdopt(w: World, tree: TreeId): { ok: boolean; why: string; cost: number } {
  const k = adoptedIn(w, tree);
  if (k >= 4) return { ok: false, why: 'Every policy adopted', cost: 0 };
  const cost = POLICY.costs[k];
  const wards = wardsNeeded(w, k);
  if (heldWards(w).length < wards) return { ok: false, why: `Hold ${wards} wards first`, cost };
  if (w.authority < cost) return { ok: false, why: `Needs ${cost} authority`, cost };
  return { ok: true, why: '', cost };
}

export function adopt(w: World, tree: TreeId): boolean {
  const check = canAdopt(w, tree);
  if (!check.ok) {
    w.say('info', 'warn', check.why);
    return false;
  }
  const spec = POLICY_TREES[tree];
  const policy = spec.policies[adoptedIn(w, tree)];
  w.authority -= check.cost;
  policy.apply(w);
  w.policies[tree]++;
  w.say('unlock', 'good', `Policy adopted: ${policy.name}. ${policy.effect}.`);
  if (w.policies[tree] === 4) {
    spec.finisher.apply(w);
    w.say('unlock', 'good', `${spec.name} complete: ${spec.finisher.name}. ${spec.finisher.effect}.`);
  }
  return true;
}
