import type { ModId, TraitId } from './types.ts';

export const VIRUS = {
  /** Mutation points a second for each infected person, plus each zombie. */
  perInfected: 0.012,
  perZombie: 0.008,
  /** Points for the first mutation, and how much more each after it needs. */
  firstAt: 18,
  growth: 1.7,
  traits: {
    airborne: { name: 'Airborne', effect: 'Spreads half again as easily between people', mods: { contact: 1.5 } },
    quickening: { name: 'Quickening', effect: 'The infected turn in two thirds of the time', mods: { incubation: 0.66 } },
    runners: { name: 'Runners', effect: 'The dead move half again as fast', mods: { zombieSpeed: 1.5 } },
    hardened: { name: 'Hardened', effect: 'The dead take two hits to put down', mods: { zombieHp: 2 } },
    resistant: { name: 'Drug resistance', effect: 'Each sample is worth a third less to the labs', mods: { research: 0.66 } },
    nocturnal: { name: 'Nocturnal', effect: 'The dead are twice as fast again after dark', mods: { nightSpeed: 2 } },
    frenzy: { name: 'Frenzy', effect: 'More of the people bitten in a break-in turn at once', mods: { bite: 1.5 } },
  } satisfies Record<TraitId, { name: string; effect: string; mods: Partial<Record<ModId, number>> }>,
} as const;
