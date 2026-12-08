export const INFECTION = {
  /** People met a second by each carrier (at full contact); those who were healthy catch it. */
  contactRate: 0.005,
  /** The sick cough and wander: each counts as this many hidden carriers for spread. */
  sickContagion: 1.2,
  /** How far contact reaches: someone this far off is met a third as often as a next-door neighbour. */
  contactRangeM: 60,
  /** Nobody beyond this many ranges is met, except by the far contact below. */
  contactReach: 3,
  /** How much more often carriers meet the people they live with than a neighbour. */
  householdContact: 3,
  /** Under a curfew, more of the contact left is with the people they live with: this much more. */
  curfewHousehold: 2.5,
  /** Share of contact with anyone at all in the district: shops, work, the bus. */
  farContact: 0.04,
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
  /** Patient zero's household holds on this long (game time), the sick and those who fall sick there: time to sample, test, and send a team. */
  patientZeroTurnSeconds: [300, 360] as [number, number],
  /** Households that call in sick at the start, one a district up to this many: only one has it. */
  reportedHomes: 8,
  /** People unwell with something else in each of the others. */
  suspectSick: [1, 2] as [number, number],
  /** A test result is only trusted for this long. */
  measurementSeconds: 60,
} as const;
