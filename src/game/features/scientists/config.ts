import { TRANSPORT } from '../transport/config.ts';

export const SCIENTISTS = {
  /** One scientist for every this many districts (at least one), shared between the hospitals. */
  districtsPerScientist: 2,
  /** Metres a second: an ambulance has priority, so it drives twice as fast as other cars. */
  driveSpeed: TRANSPORT.drive.speed * 2,
  sampleSeconds: 4,
  /** Samples from each sick person, from a home with only hidden cases, and at most from one visit. */
  perSick: 2,
  fromHidden: 1,
  maxSamples: 8,
  /** Testing one home's samples at the hospital; a hospital tests one home's at a time. */
  testSeconds: 10,
  /** A scientist's health; a break-in on them takes this much (half with an escort), and they flee back. */
  hp: 10,
  breakInDamage: 6,
  /** Seconds a wounded scientist rests at the hospital for each point of health lost before going out again. */
  healSecondsPerHp: 4,
} as const;
