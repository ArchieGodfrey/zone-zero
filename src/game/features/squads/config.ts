export const SQUADS = {
  hp: 16,
  /** Metres a second. */
  speed: 2.4,
  range: 22,
  accuracy: 0.75,
  /** Seconds between shots. */
  fireSeconds: 0.5,
  /** How often a hunting squad looks again for the nearest zombie, in seconds. */
  replanSeconds: 2,
  /** How long a shot stays drawn. */
  shotSeconds: 0.15,
} as const;
