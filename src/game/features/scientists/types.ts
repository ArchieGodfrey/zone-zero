import type { Body, Point } from '../../core/types.ts';

/** A scientist sent from a hospital to take samples from a sick household and bring them back. */
export interface Scientist extends Body {
  home: number;
  base: Point;
  path: number[] | null;
  pathAt: number;
  heading: number;
  phase: 'out' | 'sampling' | 'back';
  /** When sampling is done. */
  until: number;
  samples: number;
}

export interface ScientistsState {
  list: Scientist[];
  /** Samples scientists have brought back. */
  delivered: number;
  lost: number;
}
