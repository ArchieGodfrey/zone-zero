export type TraitId = 'airborne' | 'quickening' | 'runners' | 'hardened' | 'resistant' | 'nocturnal' | 'frenzy';

/** What a trait changes: each is a multiplier other features read through `virusMod`. */
export type ModId = 'contact' | 'incubation' | 'zombieSpeed' | 'zombieHp' | 'research' | 'nightSpeed' | 'bite';

export interface VirusState {
  traits: TraitId[];
  /** Mutation pressure built up: the more people infected, the faster it builds. */
  points: number;
  /** Points needed for the next mutation. */
  nextAt: number;
}
