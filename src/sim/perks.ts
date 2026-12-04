import { maxHp } from './shelters.ts';
import { createSquad } from './squads.ts';
import { doctrineOptions, type UnlockId } from './unlocks.ts';
import type { World } from './world.ts';

export type PerkId =
  | 'reinforced'
  | 'marksmen'
  | 'quartermaster'
  | 'logistics'
  | 'fortified'
  | 'scavengers'
  | 'sprinters'
  | 'militia'
  | 'airdrop'
  | 'broadcast'
  | 'fieldHospitals';

export interface Perk {
  id: PerkId;
  name: string;
  description: string;
  apply: (w: World) => void;
}

const MILITIA_SQUADS = 2;
const AIRDROP = { materials: 150, ammo: 150, rations: 60, medicine: 10 };

export const PERKS: Record<PerkId, Perk> = {
  reinforced: {
    id: 'reinforced',
    name: 'Reinforced barricades',
    description: 'New barricades have 50% more HP',
    apply: (w) => (w.mods.barricadeHp *= 1.5),
  },
  marksmen: {
    id: 'marksmen',
    name: 'Marksmen',
    description: 'Squads and guards hit 15% more often',
    apply: (w) => (w.mods.squadAccuracy = Math.min(0.3, w.mods.squadAccuracy + 0.15)),
  },
  quartermaster: {
    id: 'quartermaster',
    name: 'Quartermaster',
    description: 'Squads cost 30% less',
    apply: (w) => (w.mods.squadCost *= 0.7),
  },
  logistics: {
    id: 'logistics',
    name: 'Logistics corps',
    description: 'Supply runs carry twice as much',
    apply: (w) => (w.mods.carry *= 2),
  },
  fortified: {
    id: 'fortified',
    name: 'Fortified shelters',
    description: 'Shelters have 50% more HP',
    apply: (w) => {
      w.mods.shelterHp *= 1.5;
      for (const s of w.shelters) if (s.active && !s.overrun) s.hp = maxHp(w, s);
    },
  },
  scavengers: {
    id: 'scavengers',
    name: 'Scavengers',
    description: 'Every building produces 50% more',
    apply: (w) => (w.mods.production *= 1.5),
  },
  sprinters: {
    id: 'sprinters',
    name: 'Fitness drive',
    description: 'Civilians move 15% faster',
    apply: (w) => {
      w.mods.civSpeed *= 1.15;
      for (const c of w.civilians) c.speed *= 1.15;
    },
  },
  militia: {
    id: 'militia',
    name: 'Volunteer militia',
    description: `${MILITIA_SQUADS} free squads at the command post`,
    apply: (w) => {
      const cell = w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y), 20);
      if (cell < 0) return;
      for (let i = 0; i < MILITIA_SQUADS; i++) {
        const p = w.pointIn(cell);
        createSquad(w, p.x + i * 4, p.y);
      }
    },
  },
  airdrop: {
    id: 'airdrop',
    name: 'Supply drop',
    description: `+${AIRDROP.materials} materials, +${AIRDROP.ammo} ammo, +${AIRDROP.rations} rations, +${AIRDROP.medicine} medicine`,
    apply: (w) => w.gain(AIRDROP),
  },
  broadcast: {
    id: 'broadcast',
    name: 'Broadcast authority',
    description: 'Calm messaging: panic rises 40% more slowly',
    apply: (w) => (w.mods.panicGain *= 0.6),
  },
  fieldHospitals: {
    id: 'fieldHospitals',
    name: 'Field hospitals',
    description: 'Every shelter can treat the infected (1 medicine each)',
    apply: (w) => {
      w.mods.fieldHospitals = true;
      for (const s of w.shelters) if (s.active) s.treatment = true;
    },
  },
};

/** A dawn choice: a one-off commendation, or a doctrine that unlocks a capability for the run. */
export type Choice = PerkId | `doctrine:${UnlockId}`;

export const isDoctrine = (c: Choice): c is `doctrine:${UnlockId}` => c.startsWith('doctrine:');

/**
 * Three cards: doctrines (new capabilities) come first while any remain to earn, so every dawn
 * moves the player's options on; commendations fill the rest.
 */
export function rollChoices(w: World, n: number): Choice[] {
  const doctrines = shuffle(w, doctrineOptions(w)).slice(0, DOCTRINE_CARDS).map((id): Choice => `doctrine:${id}`);
  return [...doctrines, ...rollPerks(w, n - doctrines.length)];
}

const DOCTRINE_CARDS = 2;

function shuffle<T>(w: World, items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(w.rng.next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function rollPerks(w: World, n: number): PerkId[] {
  const ids = Object.keys(PERKS) as PerkId[];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(w.rng.next() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, n);
}
