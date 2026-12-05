export const INFECTION = {
  /** New infections a second, per infected person, among the healthy they live alongside (at full contact). */
  contactRate: 0.0075,
  /** Share of a district's contact that reaches each neighbouring district. */
  crossShare: 0.12,
  /** Mean seconds from infection to turning. */
  incubationSeconds: 150,
  /** When someone turns indoors, this share of the healthy people with them are bitten. */
  housemateBite: 0.25,
  /** The first cases, in one home. */
  patientZero: 3,
  /** A test result is only trusted for this long. */
  measurementSeconds: 60,
} as const;
