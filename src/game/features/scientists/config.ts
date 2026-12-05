export const SCIENTISTS = {
  cost: 10,
  /** Adding a call to a scientist already out costs less than sending another. */
  stopCost: 4,
  /** Metres a second: they drive twice as fast as they used to, the fastest on the roads — ambulances have priority. On foot, where the roads do not reach. */
  driveSpeed: 20,
  walkSpeed: 3.2,
  sampleSeconds: 4,
  /** Samples from each sick person, from a home with only hidden cases, and at most from one visit. */
  perSick: 2,
  fromHidden: 1,
  maxSamples: 8,
  /** At a door, on foot, the dead catch a scientist who comes this close. */
  caughtM: 2.5,
} as const;
