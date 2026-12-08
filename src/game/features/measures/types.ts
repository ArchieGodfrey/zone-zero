import type { Point } from '../../core/types.ts';

/** Measures that run until lifted. */
export type MeasureId = 'testing' | 'curfew' | 'quarantine';
/** Things done once, now. */
export type ActionId = 'evacuate' | 'fortify' | 'strike' | 'siren';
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
  /**
   * When an evacuation was ordered: its people walk to shelters elsewhere over the next seconds
   * or so. Null when none is under way.
   */
  evacuatingAt: number | null;
  /** Evacuation has been ordered here: it is never ordered twice. */
  evacuated: boolean;
  /** When its perimeter was barricaded: from then on nothing gets in or out, the dead included. */
  fortifiedAt: number | null;
  /** Barricade still to stand, in the order it goes up: from the middle of each border outwards. Empty when none is being built. */
  fortifying: number[];
  /** Seconds of building carried over to the next piece. */
  fortifyCarry: number;
  /** When something will next come up under a curfew or quarantine here. */
  incidentAt: number;
  /** Warned that trust here is nearly gone, and whether people are panicking and fleeing. */
  lowWarned: boolean;
  panicking: boolean;
}

export interface Strike extends Point {
  /** When it lands. */
  at: number;
  district: number;
}

/** Something come up under a curfew or quarantine, waiting for an answer until `until`. */
export interface Incident extends Point {
  id: number;
  kind: IncidentKind;
  district: number;
  until: number;
}

export type IncidentKind = 'gathering' | 'supplies';
/** The answers: act (break up the crowd, send supplies), or let it be. */
export type IncidentAnswer = 'act' | 'leave';

export interface MeasuresState {
  /** Spent on measures and unlocks, earned by the districts: more the more people trust you. */
  funds: number;
  /** The city's people at the start, for each district's share of the income. */
  population: number;
  incidents: Incident[];
  byDistrict: DistrictMeasures[];
  strikes: Strike[];
  /** People killed by strikes, for the record. */
  struck: number;
  /** Barricade cells placed so far, so the renderer can notice a fortify. */
  barricades: number;
}
