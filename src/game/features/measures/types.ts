export type MeasureId = 'testing' | 'curfew' | 'quarantine';

export interface DistrictMeasures {
  testing: boolean;
  curfew: boolean;
  quarantine: boolean;
  /** 0 to 1: how far people go along with you here. Measures work as well as people trust you. */
  trust: number;
  /** Turned cases seen so far, to notice new ones. */
  turnedSeen: number;
  /** Fractions of an isolated case carried to the next tick. */
  isolateCarry: number;
}

export interface MeasuresState {
  /** Spent on measures, earned over time; more when people trust you. */
  authority: number;
  byDistrict: DistrictMeasures[];
}
