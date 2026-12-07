import { SCIENTISTS } from '../scientists/config.ts';

export const WARDS = {
  /** Metres a second: a quarantine team drives with blue lights, as fast as an ambulance. */
  driveSpeed: SCIENTISTS.driveSpeed,
  /** Sending a team to take a home's confirmed sick into quarantine. */
  cost: 20,
  /** Trust lost in the district when they are taken: far less than clearing the house. */
  trust: 0.04,
  /** The people in a team, who turn with a patient who turns on the way. */
  crew: 3,
  /** Chance a second of an outbreak at a hospital is this times the square of the patients held: a few are safe enough, a crowd is not. */
  outbreakPerPatientSquared: 0.00006,
  /** Of the people sheltering in a hospital when it breaks out, this share are bitten. */
  outbreakBite: 0.3,
} as const;
