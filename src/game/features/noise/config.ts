import type { NoiseKind } from './types.ts';

export const NOISE = {
  kinds: {
    gunfire: { radius: 40, seconds: 3 },
    blast: { radius: 140, seconds: 12 },
    siren: { radius: 130, seconds: 45 },
  } satisfies Record<NoiseKind, { radius: number; seconds: number }>,
  /** A source that has moved this far makes its noise somewhere new. */
  moveM: 15,
  /** The dead stop this close to what they heard and mill about. */
  arriveM: 6,
} as const;
