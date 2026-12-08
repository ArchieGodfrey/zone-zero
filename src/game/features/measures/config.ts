import type { ActionId, MeasureId, TeamId } from './types.ts';

export const MEASURES = {
  startAuthority: 100,
  /** Authority a second: this much, plus this much more at full average trust. */
  income: 1,
  incomeAtFullTrust: 2,
  startTrust: 0.7,
  /** Trust drifts back towards this, closing this share of the gap a second, while no harsh measure runs (nor its station is closed). */
  restingTrust: 0.75,
  trustRecovery: 0.04,
  /** Trust lost for each new turned case in a district. */
  trustPerTurned: 0.01,
  /** Below this trust, people slip across even a quarantined border. */
  unrestBelow: 0.3,
  standing: {
    /** Starting one costs `start`, and up to `distrust` more the less people trust you there. */
    testing: { name: 'Testing', start: 0, distrust: 30, perSecond: 0.3, trust: 0.0015, blurb: 'A test team opens a test centre people visit, and booths on the roads out: confirms the sick and finds hidden cases' },
    curfew: { name: 'Curfew', start: 0, distrust: 50, perSecond: 0.2, trust: 0.006, blurb: 'Halves contact inside the district, and fewer board its trains: but shut in, households pass it among themselves more' },
    quarantine: { name: 'Quarantine', start: 0, distrust: 70, perSecond: 0.6, trust: 0.004, blurb: 'Sends everyone home and seals its borders: nothing gets across. Includes testing, door to door, and a curfew' },
  } satisfies Record<MeasureId, { name: string; start: number; distrust: number; perSecond: number; trust: number; blurb: string }>,
  /**
   * With trust nearly gone, a warning; at none, panic: people flee the district, and only
   * barricades hold them. It passes once trust is back above `endAbove`.
   */
  panic: { warnAt: 0.05, rearmAbove: 0.15, at: 0.001, endAbove: 0.1 },
  /** Test teams: one for every this many districts, at least `min`. Testing a district, or screening a departure, takes one. */
  testTeams: { districtsPer: 4, min: 2 },
  /** Curfews and quarantines wear trust down faster the longer they run: their drain grows by its own size every this many seconds. */
  fatigueSeconds: 240,
  /** Trust levels a standing measure can be set to lift itself at. */
  autoLiftAt: [0.5, 0.25, 0.1, 0],
  /** A quarantine holds once everyone out is home, or after this long whoever is still out. */
  sealWithinSeconds: 40,
  /** How much contact a curfew takes away, at full trust. */
  curfewCut: 0.5,
  actions: {
    evacuate: { name: 'Evacuate', cost: 40, trust: 0.08, perSecond: 20, blurb: 'Walks the healthy to shelters in other districts over the next seconds; the sick stay. Untested, hidden infection goes with them' },
    fortify: {
      name: 'Fortify',
      perCell: 0.2,
      trust: 0.05,
      blurb: 'A last resort: barricades the whole edge of the district. Nothing gets in or out, the dead included, and whoever is still inside is left to them',
    },
    siren: { name: 'Siren', cost: 25, blurb: 'Sets off a siren where you click: the dead within earshot go to it instead of to doors. Outside a barricade, it pulls those inside to the edge' },
    strike: { name: 'Strike', cost: 80, trust: 0.12, blurb: 'Hits the biggest horde here after a short warning: everyone in the blast dies, people too' },
  } satisfies Record<ActionId, { name: string; blurb: string; cost?: number; perCell?: number; perSecond?: number; trust?: number }>,
  teams: {
    foot: { name: 'On foot', cost: 20, speed: 2.4, blurb: 'Walks from the command post' },
    car: { name: 'By car', cost: 45, speed: 14, blurb: 'Drives from the command post' },
    heli: { name: 'By helicopter', cost: 90, speed: 45, blurb: 'Flies straight there' },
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
