import type { Point } from '../../core/types.ts';

/** Measures that run until lifted. */
export type MeasureId = 'testing' | 'curfew' | 'quarantine';
/** Things done once, now. */
export type ActionId = 'evacuate' | 'fortify' | 'strike';
/** How a response team gets there: you pay for speed. */
export type TeamId = 'foot' | 'car' | 'heli';

export interface DistrictMeasures {
  testing: boolean;
  curfew: boolean;
  quarantine: boolean;
  /** 0 to 1: how far people go along with you here. Measures work as well as people trust you. */
  trust: number;
  /** Turned cases seen so far, to notice new ones. */
  turnedSeen: number;
  /**
   * Once a quarantine is ordered, people out and about head home first: the border holds only
   * from this time on. Null while they are still on their way, or with no quarantine.
   */
  sealedAt: number | null;
  /** When the quarantine was ordered. */
  orderedAt: number;
  /** Each standing measure lifts itself once trust falls below its level, if one is set. */
  liftBelow: Record<MeasureId, number | null>;
}

export interface Strike extends Point {
  /** When it lands. */
  at: number;
  district: number;
}

export interface MeasuresState {
  /** Spent on measures, earned over time; more when people trust you. */
  authority: number;
  byDistrict: DistrictMeasures[];
  strikes: Strike[];
  /** People killed by strikes, for the record. */
  struck: number;
}
