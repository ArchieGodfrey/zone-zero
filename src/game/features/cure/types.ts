export type BreakthroughId = 'rapidTests' | 'contactTracing' | 'antivirals' | 'sedation' | 'fieldLabs' | 'massProduction';

/** What a breakthrough changes: each is a multiplier other features read through `cureMod`. */
export type CureModId = 'visits' | 'traced' | 'turnDelay' | 'housemateBite' | 'labSpeed' | 'rollout';

export interface CureState {
  /** The breakthrough picked at each milestone, or null until it is reached and chosen. */
  picks: (BreakthroughId | null)[];
  /** 0 to 1. At 1 the cure is ready and rolls out. */
  research: number;
  /** Hospitals (shelter ids) you have set up as labs. */
  labs: number[];
  /** Samples waiting to be studied: cases isolated by testing and zombies put down. */
  samples: number;
  /** Cases found and zombies killed already counted as samples. */
  foundSeen: number;
  killedSeen: number;
  /** Districts the cure has reached. */
  cured: boolean[];
  /** When the next district gets it. */
  nextRolloutAt: number;
  /** Whether the first samples have been announced, with where they can be studied. */
  announced: boolean;
  /** Samples studied so far: enough of them shows how long the sick have before they turn. */
  studied: number;
  /** How many times research has been funded: each costs more than the last. */
  funded: number;
}
