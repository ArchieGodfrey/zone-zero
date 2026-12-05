export interface CureState {
  /** 0 to 1. At 1 the cure is ready and rolls out. */
  research: number;
  /** Districts the cure has reached. */
  cured: boolean[];
  /** When the next district gets it. */
  nextRolloutAt: number;
  /** How many times research has been funded: each costs more than the last. */
  funded: number;
}
