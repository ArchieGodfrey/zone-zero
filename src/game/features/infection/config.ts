export const INFECTION = {
  /** New infections a second, per infected person, among the healthy they live alongside (at full contact). */
  contactRate: 0.005,
  /** The sick cough and wander: each counts as this many hidden carriers for spread. */
  sickContagion: 1.2,
  /** Share of a district's contact that reaches each neighbouring district. */
  crossShare: 0.12,
  /** Mean seconds from infection to falling sick, unseen. */
  incubationSeconds: 90,
  /** How contagious a known case is, keeping away from others at home, against one nobody has confirmed. */
  isolatedContagion: 0.15,
  /** How long each sick person has before they turn, at random between these. */
  sickSeconds: [90, 150] as [number, number],
  /** Nobody turns in the first this-many seconds: time to set up once the first sick are reported. */
  graceSeconds: 90,
  /** When someone turns indoors, this share of the healthy people with them are bitten. */
  housemateBite: 0.25,
  /** The first cases, in one home: some already sick and reported, the rest hidden. */
  patientZeroSick: 2,
  patientZeroHidden: 3,
  /** Patient zero's sick hold on this long: time to sample, test, and send a team. */
  patientZeroTurnSeconds: [300, 360] as [number, number],
  /** Households that call in sick at the start, one a district up to this many: only one has it. */
  reportedHomes: 8,
  /** People unwell with something else in each of the others. */
  suspectSick: [1, 2] as [number, number],
  /** A test result is only trusted for this long. */
  measurementSeconds: 60,
} as const;
