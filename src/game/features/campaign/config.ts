export const CAMPAIGN = {
  /** The city falls when this share of its people are infected, turned or dead. */
  loseShare: 0.6,
  /** Order collapses when average trust falls below this. */
  collapseTrust: 0.1,
} as const;
