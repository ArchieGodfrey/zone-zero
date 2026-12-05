export type MeasureId = 'testing' | 'checkpoints' | 'curfew' | 'quarantine';
export type CityMeasureId = 'hygiene' | 'surveillance';

export interface DistrictMeasures {
  testing: boolean;
  checkpoints: boolean;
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
  /** Measures across the whole city. */
  city: Record<CityMeasureId, boolean>;
  /** When surveillance last estimated every district. */
  surveyedAt: number;
}
