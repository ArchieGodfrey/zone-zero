import type { Body, Point } from '../../core/types.ts';

/**
 * A scientist sent from a hospital to take samples from sick households and bring them back. They
 * drive, and are on foot only at each door; more stops mean more samples, back later.
 */
export interface Scientist extends Body {
  /** Homes to call at, in order; `stop` is the one they are on. */
  stops: number[];
  stop: number;
  base: Point;
  /** The road route they are driving, or, where the roads do not reach, cells to walk. */
  route: Point[] | null;
  at: number;
  path: number[] | null;
  pathAt: number;
  heading: number;
  phase: 'out' | 'sampling' | 'back';
  /** When sampling at this stop is done. */
  until: number;
  samples: number;
}

export interface ScientistsState {
  list: Scientist[];
  /** Samples scientists have brought back. */
  delivered: number;
  lost: number;
}
