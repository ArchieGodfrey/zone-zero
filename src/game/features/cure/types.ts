export interface CureState {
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
  /** Samples studied so far: enough of them shows how long the sick have before they turn. */
  studied: number;
  /** How many times research has been funded: each costs more than the last. */
  funded: number;
}
