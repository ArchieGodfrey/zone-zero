export const CURE = {
  /** Setting up a lab in a hospital. */
  openLab: { cost: 60 },
  /** Samples a lab studies a second, and research each one is worth. */
  samplesPerSecond: 0.25,
  researchPerSample: 0.006,
  /** A lab works only while its district is under control: below this true infection. */
  controlBelow: 0.1,
  /** Funding a lab: authority for research, each round dearer than the last. */
  fund: { cost: 60, costStep: 30, gain: 0.04 },
  /** Samples studied before the labs can say how long each sick person has left. */
  knowTurningAfter: 6,
  /** Seconds for the cure to reach each district once it is ready. */
  rolloutSeconds: 12,
} as const;
