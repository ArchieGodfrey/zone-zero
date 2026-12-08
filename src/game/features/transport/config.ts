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
    busSpeed: 9,
    trainSpeed: 16,
    /** Bus routes in from the edge, only when the city has fewer real stations than this. */
    minLines: 1,
    /** Homes near the stop the passengers go to. */
    homesNearStop: 10,
  },
  /**
   * Each station runs its own timetable: a service in from outside, people off, people on, and away
   * again. Nobody coming in carries it; anyone leaving with it loses the city.
   */
  stations: {
    /** Each station's first departure comes this long into the run: time to set screening going. */
    firstAt: [90, 150] as [number, number],
    everySeconds: [70, 100] as [number, number],
    /** Across the city, at most this many services are due within any minute; a later one waits, this many seconds at a time. */
    spacing: { perMinute: 2, stepSeconds: 5 },
    /** People off, and people on, each service. A curfew thins those boarding. */
    passengers: [6, 12] as [number, number],
    /** Seconds at the platform between boarding and leaving: the time to decide about it. */
    dwellSeconds: 20,
    /** Share of those boarding from the districts next to the station's. */
    fromNeighbours: 0.3,
    /** The visibly sick travel this much less than anyone else. */
    unwellTravel: 0.3,
    /** Authority each departure brings in: the city working. */
    departureFunds: 4,
    /** Screening a departure finds everyone visibly sick, and this share of those carrying it unseen; it holds the departure this long. */
    screenHidden: 0.6,
    screenSeconds: 15,
    /** Closing costs this much trust at once; while closed, the district earns less. */
    closeTrustAtOnce: 0.05,
    /** On a crowded platform, each carrier infects others waiting at this rate a second, per person. */
    crowdContact: 0.004,
    /** Below this trust in its district, people ignore a closure. */
    ignoreBelow: 0.25,
    /** Holding a departure to take the sick off costs this much trust there, and this long. */
    holdTrust: 0.02,
    holdSeconds: 6,
  },
  /** People panicking with no trust left flee by the carload this often, whatever border stands, unless it is barricaded. */
  panic: { everySeconds: 2.5, people: [3, 6] as [number, number] },
  /** A quarantine that has lost the people's trust leaks: a carload gets out every so often. */
  breakout: { trustBelow: 0.4, everySeconds: 20, people: [2, 4] as [number, number] },
} as const;
