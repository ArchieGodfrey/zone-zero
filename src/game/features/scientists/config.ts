import { TRANSPORT } from '../transport/config.ts';

export const SCIENTISTS = {
  cost: 10,
  /** Adding a call to a scientist already out costs less than sending another. */
  stopCost: 4,
  /** Metres a second: an ambulance has priority, so it drives twice as fast as other cars. */
  driveSpeed: TRANSPORT.drive.speed * 2,
  sampleSeconds: 4,
  /** Samples from each sick person, from a home with only hidden cases, and at most from one visit. */
  perSick: 2,
  fromHidden: 1,
  maxSamples: 8,
} as const;
