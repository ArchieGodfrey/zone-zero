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
}

export interface ScientistsState {
  list: Scientist[];
  /** Samples scientists have brought back. */
  delivered: number;
  lost: number;
  /** Homes a scientist has been inside: each is sampled once. */
  sampled: Set<number>;
}
