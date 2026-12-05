export const ZOMBIES = {
  /** Metres a second, at random between these. */
  speed: [1.5, 2.2] as [number, number],
  /** Faster in the dark by this share. */
  nightSpeed: 0.3,
  hp: 1,
  /** Seconds between blows on a door or a squad. */
  attackSeconds: 1.5,
  /** Damage a blow does to a squad. */
  bite: 1,
  /** A zombie picks at random among this many of the occupied buildings nearest it. */
  targetChoices: 3,
  /** Seconds stuck on a corner before it is stepped along its path. */
  stuckSeconds: 4,
  /** How close a zombie has to be to a door, or a squad, to strike it. */
  reachM: 4,
  /** Share of the people in a building that are bitten when it is broken into; the rest flee. */
  breachBite: 0.6,
  /** Share of those bitten in a break-in who turn there and then; the rest incubate. */
  turnOnBite: 0.6,
  /** A zombie this close to one that has picked a building goes for it too, this often. */
  herdM: 18,
  herdChance: 0.7,
} as const;
