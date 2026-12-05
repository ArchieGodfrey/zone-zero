export const SCIENTISTS = {
  cost: 10,
  /** Metres a second, on foot. */
  speed: 3.2,
  sampleSeconds: 4,
  /** Samples from each sick person, from a home with only hidden cases, and at most from one visit. */
  perSick: 2,
  fromHidden: 1,
  maxSamples: 8,
  /** The dead catch a scientist who comes this close. */
  caughtM: 2.5,
} as const;
