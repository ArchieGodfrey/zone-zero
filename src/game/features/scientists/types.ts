import type { Body, Point } from '../../core/types.ts';

/**
 * A scientist sent from a hospital to take samples from sick households and bring them back. They
 * always drive, by ambulance, and go inside each home to take samples while it waits at the door;
 * more stops mean more samples, back later.
 */
export interface Scientist extends Body {
  /** Homes to call at, in order; `stop` is the one they are on. */
  stops: number[];
  stop: number;
  base: Point;
  /** The way they are driving: by road, or across open ground where the roads do not reach. */
  route: Point[] | null;
  at: number;
  heading: number;
  phase: 'out' | 'sampling' | 'back';
  /** When sampling at this stop began, and when it is done. */
  from: number;
  until: number;
  samples: number;
  /** The hospital they drive from and back to, or -1 for the command post. */
  lab: number;
  /** What each home visited gave, for the hospital to test. */
  taken: Taken[];
  /** Seconds until their escort, if they have one, can fire again. */
  escortCooldown: number;
  /** When they were sent on their rounds: re-routing takes the longest-busy first. */
  sentAt: number;
  hp: number;
}

export interface Taken {
  home: number;
  samples: number;
  /** Whether the samples carry the virus: the hospital's test will say so. */
  positive: boolean;
}

/** One home's samples being tested at a hospital: queued behind the others there, then a result. */
export interface Diagnosis extends Taken {
  lab: number;
  x: number;
  y: number;
  from: number;
  until: number;
}

export interface ScientistsState {
  list: Scientist[];
  /** Wounded scientists resting at a hospital (or the command post, -1) until they are well again. */
  recovering: { lab: number; until: number }[];
  /** Scientists in hand at each hospital (by shelter id; -1 for the command post), ready to send. */
  ready: Record<number, number>;
  /** Every scientist taken on so far, the lost included. */
  hired: number;
  /** Samples scientists have brought back. */
  delivered: number;
  lost: number;
  /** Homes sampled whose result is not in yet: each is sampled once. */
  sampled: Set<number>;
  testing: Diagnosis[];
}
