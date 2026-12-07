export const TRANSPORT = {
  /** People out on foot: trips a second per thousand people in a district, how far they go, and at most how many at once. */
  walk: { perThousand: 1, speed: 1.6, rangeM: 150, max: 600 },
  /** Cars between neighbouring districts: trips a second per thousand people, to each neighbour. */
  drive: { perThousand: 0.1, speed: 11, max: 160 },
  /**
   * The run opens at 8am with the city already up and about: this many seconds of trips are set
   * going when it loads, each partway along, so the streets are not empty while they build up.
   */
  warmSeconds: 50,
  arrivals: {
    /** The first bus or train, then one every so often. */
    firstAt: 75,
    everySeconds: [55, 85] as [number, number],
    passengers: [10, 20] as [number, number],
    /** Nobody coming in carries it at first: it starts in the city, in one district. */
    cleanSeconds: 480,
    /** Share of passengers infected without knowing it after that: rising by the minute, and with the virus's spread. */
    infectedShare: 0.04,
    sharePerMinute: 0.008,
    maxShare: 0.3,
    busSpeed: 9,
    trainSpeed: 16,
    dwellSeconds: 4,
    /** Bus routes in from the edge, when the city has fewer stations than this. */
    minLines: 3,
    /** Homes near the stop the passengers go to. */
    homesNearStop: 10,
  },
  /** A quarantine that has lost the people's trust leaks: a carload gets out every so often. */
  breakout: { trustBelow: 0.4, everySeconds: 20, people: [2, 4] as [number, number] },
} as const;
