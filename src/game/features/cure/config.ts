export const CURE = {
  /** Research a second from the command post's own lab. */
  base: 0.0001,
  /** Research a second from each hospital in a district under control. */
  perHospital: 0.0004,
  /** A district is under control below this true infection. */
  controlBelow: 0.1,
  /** Funding: authority spent for research gained. */
  fund: { cost: 60, costStep: 30, gain: 0.04 },
  /** Seconds for the cure to reach each district once it is ready. */
  rolloutSeconds: 12,
} as const;
