export interface DistrictInfection {
  /** People who have turned here so far: everyone knows about these. */
  turned: number;
  /** Cases testing has found and isolated here. */
  found: number;
  /** The true share infected, as of the last test, and when that was (-1: never tested). */
  measured: number;
  measuredAt: number;
  /** Fractions of an infection or a falling sick carried to the next tick. */
  spreadCarry: number;
  sickCarry: number;
}

export interface InfectionState {
  byDistrict: DistrictInfection[];
  /** Where it started: the home of the first case. */
  origin: { x: number; y: number; district: number };
  /** The households that called in sick at the start, patient zero's among them. */
  reported: number[];
}
