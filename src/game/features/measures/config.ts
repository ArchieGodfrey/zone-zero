import type { ActionId, MeasureId, TeamId } from './types.ts';

export const MEASURES = {
  startFunds: 100,
  /**
   * Authority a second the whole city earns at full trust with nothing in force. Each district
   * earns its share by its people, times its trust, less what its measures cut.
   */
  income: 3.4,
  startTrust: 0.7,
  /** Trust drifts back towards this, closing this share of the gap a second, while no curfew or quarantine runs (nor its station is closed). */
  restingTrust: 0.75,
  trustRecovery: 0.04,
  /** Trust lost for each new turned case in a district. */
  trustPerTurned: 0.01,
  /** Below this trust, people slip across even a quarantined border. */
  unrestBelow: 0.3,
  /**
   * Starting one costs `start` funds, and up to `distrust` more the less people trust you
   * there, and `trust` at once. While it runs, the district earns `cut` less.
   */
  standing: {
    testing: { name: 'Testing', start: 0, distrust: 30, trust: 0.02, cut: 0.1, blurb: 'A test team opens a test centre and booths on the roads out. Positives are isolated, and their households traced for you to act on' },
    curfew: { name: 'Curfew', start: 0, distrust: 50, trust: 0.06, cut: 0.5, blurb: 'Squads patrol the streets: halves contact, and they fight the dead they meet. Shut in, households pass it among themselves more' },
    quarantine: { name: 'Quarantine', start: 0, distrust: 70, trust: 0.1, cut: 0.9, blurb: 'Sends everyone home, seals its borders and closes its station. Includes a curfew, its squads, and testing door to door' },
  } satisfies Record<MeasureId, { name: string; start: number; distrust: number; trust: number; cut: number; blurb: string }>,
  /** A curfew or quarantine takes one squad for every this many people living in the district, at least one. */
  peoplePerSquad: 500,
  /** Ordered everywhere at once by zoning, each district's measure costs this share of its own price. */
  zoningShare: 0.75,
  /** A district whose station is closed earns this much less. */
  stationCut: 0.2,
  /**
   * Under a curfew or quarantine, something comes up now and then that wants an answer: a crowd
   * gathering, or a shut-in district running short. Unanswered, the default happens.
   */
  incidents: {
    everySeconds: [70, 130] as [number, number],
    answerSeconds: 25,
    /** A crowd: break it up for this much trust, or let it be and it spreads among this many. */
    gathering: { trust: 0.04, size: 24, radiusM: 70 },
    /** Supplies for a quarantine: send them for this much funds, or trust falls this much. */
    supplies: { cost: 40, trust: 0.1 },
  },
  /**
   * With trust nearly gone, a warning; at none, panic: people flee the district, and only
   * barricades hold them. It passes once trust is back above `endAbove`.
   */
  panic: { warnAt: 0.05, rearmAbove: 0.15, at: 0.001, endAbove: 0.1 },
  /** Test teams: one for every this many districts, at least `min`. Testing a district, or screening a departure, takes one. */
  testTeams: { districtsPer: 4, min: 2 },
  /** A quarantine holds once everyone out is home, or after this long whoever is still out. */
  sealWithinSeconds: 40,
  /** How much contact a curfew takes away, at full trust. */
  curfewCut: 0.5,
  actions: {
    evacuate: { name: 'Evacuate', cost: 40, trust: 0.08, perSecond: 20, blurb: 'Walks the healthy to shelters in other districts over the next seconds; the sick stay. Untested, hidden infection goes with them' },
    fortify: {
      name: 'Fortify',
      /** Seconds for each length of barricade along a border; every border is built at once, from its middle out. */
      secondsPerCell: 0.3,
      perCell: 0.2,
      trust: 0.05,
      blurb: 'A last resort: barricades the whole edge of the district. Nothing gets in or out, the dead included, and whoever is still inside is left to them',
    },
    siren: { name: 'Siren', cost: 25, blurb: 'Sets off a siren where you click: the dead within earshot go to it instead of to doors. Outside a barricade, it pulls those inside to the edge' },
    strike: { name: 'Strike', cost: 80, trust: 0.12, blurb: 'Hits the biggest horde here after a short warning: everyone in the blast dies, people too' },
  } satisfies Record<ActionId, { name: string; blurb: string; cost?: number; perCell?: number; perSecond?: number; secondsPerCell?: number; trust?: number }>,
  teams: {
    foot: { name: 'On foot', cost: 20, speed: 2.4, blurb: 'Walks from the command post' },
    car: { name: 'By car', cost: 45, speed: 14, blurb: 'Drives from the command post' },
    heli: { name: 'By helicopter', cost: 110, speed: 45, blurb: 'Flies straight there' },
  } satisfies Record<TeamId, { name: string; cost: number; speed: number; blurb: string }>,
  /** Sending a squad to clear a sick home: everyone inside dies, and the district never forgives it. */
  terminate: { name: 'Terminate', cost: 30, trust: 0.25 },
  strike: { radius: 22, delay: 3 },
  /**
   * What fortifying costs in trust: a little for the barricades, much more for each person shut in
   * with the dead, up to a cap. Every other district loses a share of it too: word gets round.
   */
  fortifyTrust: { perTrapped: 0.002, max: 0.75, elsewhere: 0.3 },
} as const;
