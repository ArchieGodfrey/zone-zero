import type { Body, Point } from '../../core/types.ts';

/** Who is going to be tested: the hidden infected look as healthy as anyone; the unwell and known cases show it. */
export type Carries = 'healthy' | 'hidden' | 'unwell' | 'confirmed';

/** Someone on their way from home to a district's test centre. */
export interface Visitor extends Body {
  district: number;
  home: number;
  path: number[] | null;
  pathAt: number;
  heading: number;
  carries: Carries;
  /** Too far to walk: they drive to the centre, along this road route. */
  driving: boolean;
  route: Point[] | null;
  at: number;
}

/** A testing booth on a road out of a district, checking the cars that cross. */
export interface Booth extends Point {
  /** The neighbouring district the road leads to. */
  toward: number;
  heading: number;
}

export interface Centre {
  kind: 'home' | 'shelter';
  id: number;
  door: Point;
}

/** Where a test came back positive, for a moment on the map. */
export interface Positive extends Point {
  t: number;
}

export interface DistrictTesting {
  /** The building turned into a test centre, chosen the first time testing starts here. */
  centre: Centre | null;
  booths: Booth[];
  visitCarry: number;
  /** Results waiting to be reported together, so a busy centre does not flood the alerts. */
  sickPending: number;
  foundPending: number;
  reportAt: number;
}

export interface TestingState {
  byDistrict: DistrictTesting[];
  visitors: Visitor[];
  positivesAt: Positive[];
  tested: number;
  positives: number;
  /** Test kits in hand: test centres, booths and station screening all draw on them. */
  kits: number;
  /** Tests that could not be done for want of a kit, since the last warning. */
  shortBy: number;
  warnedAt: number;
}
