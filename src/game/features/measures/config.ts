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
    testing: { name: 'Testing', start: 20, perSecond: 0.3, trust: 0.001, blurb: 'Finds the hidden infection here, and isolates the cases it finds' },
    curfew: { name: 'Curfew', start: 25, perSecond: 0.2, trust: 0.006, blurb: 'Halves contact inside the district' },
    quarantine: { name: 'Quarantine', start: 50, perSecond: 0.4, trust: 0.005, blurb: 'Seals its borders: no spread, no people and no dead get across' },
  } satisfies Record<MeasureId, { name: string; start: number; perSecond: number; trust: number; blurb: string }>,
  /** Share of a district's infected and sick that testing isolates each second, at full trust. */
  isolateRate: 0.03,
  /** Cases a second testing isolates at least, at full trust, so a handful does not linger for minutes. */
  isolateFloor: 0.2,
  /** How much contact a curfew takes away, at full trust. */
  curfewCut: 0.5,
  actions: {
    evacuate: { name: 'Evacuate', cost: 40, trust: 0.08, blurb: 'Moves the healthy to shelters elsewhere; the sick stay. Untested, hidden infection goes with them' },
    fortify: { name: 'Fortify', perHome: 0.6, blurb: 'Boards up every occupied home here: their doors hold out twice as long' },
    strike: { name: 'Strike', cost: 80, trust: 0.12, blurb: 'Hits the biggest horde here after a short warning: everyone in the blast dies, people too' },
  } satisfies Record<ActionId, { name: string; blurb: string; cost?: number; perHome?: number; trust?: number }>,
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
