export const COMMUTERS = {
  /** Trips a second from a district to each neighbour, per thousand people living there. */
  tripsPerThousand: 0.35,
  /** Metres a second. */
  speed: 3,
  /** At most this many on the streets at once. */
  max: 400,
} as const;
