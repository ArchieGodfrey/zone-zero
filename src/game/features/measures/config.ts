import type { ActionId, MeasureId, TeamId } from './types.ts';

export const MEASURES = {
  startAuthority: 100,
  /** Authority a second: this much, plus this much more at full average trust. */
  income: 1,
  incomeAtFullTrust: 2,
  startTrust: 0.7,
  /** Trust drifts back towards this, closing this share of the gap a second, while no harsh measure runs. */
  restingTrust: 0.75,
  trustRecovery: 0.04,
  /** Trust lost for each new turned case in a district. */
  trustPerTurned: 0.01,
  /** Below this trust, people slip across even a quarantined border. */
  unrestBelow: 0.3,
  standing: {
    testing: { name: 'Testing', start: 0, perSecond: 0.3, trust: 0.0015, blurb: 'Opens a test centre people visit, and booths on the roads out: confirms the sick and finds hidden cases' },
    curfew: { name: 'Curfew', start: 0, perSecond: 0.2, trust: 0.006, blurb: 'Halves contact inside the district' },
    quarantine: { name: 'Quarantine', start: 0, perSecond: 0.4, trust: 0.004, blurb: 'Sends everyone home, then seals its borders: no spread, no people and no dead get across' },
  } satisfies Record<MeasureId, { name: string; start: number; perSecond: number; trust: number; blurb: string }>,
  /** Trust levels a standing measure can be set to lift itself at. */
  autoLiftAt: [0.5, 0.25, 0.1, 0],
  /** A quarantine holds once everyone out is home, or after this long whoever is still out. */
  sealWithinSeconds: 40,
  /** How much contact a curfew takes away, at full trust. */
  curfewCut: 0.5,
  actions: {
    evacuate: { name: 'Evacuate', cost: 40, trust: 0.08, perSecond: 20, blurb: 'Walks the healthy to shelters in other districts over the next seconds; the sick stay. Untested, hidden infection goes with them' },
    fortify: { name: 'Fortify', perCell: 0.2, trust: 0.08, blurb: 'Runs barricades along the district’s open perimeter: people on foot cannot get in or out across it' },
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
  /** Boarding up a door: it holds this much more. A hospital's doors, from its own panel, cost this. */
  boardUpGain: 1,
  hospitalBoardUp: 15,
} as const;
