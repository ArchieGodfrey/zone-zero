import type { Point } from '../../core/types.ts';

/** What made it: a squad shooting, a strike landing, or a siren the player set off. */
export type NoiseKind = 'gunfire' | 'blast' | 'siren';

export interface Noise extends Point {
  id: number;
  kind: NoiseKind;
  /** The dead within this many metres hear it. */
  radius: number;
  from: number;
  until: number;
  /** Who keeps making it, such as a squad still firing, so its noise is one sound, not many. */
  source: number;
}

export interface NoiseState {
  list: Noise[];
}
