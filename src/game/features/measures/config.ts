import type { CityMeasureId, MeasureId } from './types.ts';

export const MEASURES = {
  startAuthority: 100,
  /** Authority a second: this much, plus this much more at full average trust. */
  income: 1,
  incomeAtFullTrust: 2,
  startTrust: 0.7,
  /** Trust drifts back towards this when nothing is pressing on it. */
  restingTrust: 0.75,
  /** Share of the gap to resting trust closed each second. */
  trustRecovery: 0.04,
  /** Trust lost for each new turned case in a district. */
  trustPerTurned: 0.01,
  /** Below this trust, people slip across even a quarantined border. */
  unrestBelow: 0.3,
  standing: {
    testing: { name: 'Testing', start: 20, perSecond: 0.3, trust: 0.001, blurb: 'Reveals the true infection here and isolates cases it finds' },
    checkpoints: { name: 'Checkpoints', start: 20, perSecond: 0.15, trust: 0.002, blurb: 'Screens people crossing its borders: spread to and from its neighbours drops by more than half' },
    curfew: { name: 'Curfew', start: 25, perSecond: 0.2, trust: 0.006, blurb: 'Halves contact inside the district' },
    quarantine: { name: 'Quarantine', start: 50, perSecond: 0.4, trust: 0.012, blurb: 'Stops spread and the dead crossing its borders' },
  } satisfies Record<MeasureId, { name: string; start: number; perSecond: number; trust: number; blurb: string }>,
  /** Across the whole city: running costs a second, and what each does. */
  city: {
    hygiene: { name: 'Hygiene campaign', start: 30, perSecond: 0.4, blurb: 'Masks, handwashing, distance: contact drops everywhere', cut: 0.15 },
    surveillance: { name: 'Surveillance', start: 60, perSecond: 0.5, blurb: 'Estimates every district\'s infection every so often, without testing it', every: 20 },
  } satisfies Record<CityMeasureId, { name: string; start: number; perSecond: number; blurb: string; cut?: number; every?: number }>,
  /** How much of the spread across a district's borders checkpoints stop, at full trust. */
  checkpointCut: 0.6,
  /** Boarding up every occupied home in a district, per home; and a public meeting to rebuild trust. */
  fortify: { name: 'Fortify', perHome: 0.6, blurb: 'Boards up every occupied home here: their doors hold out twice as long' },
  reassure: { name: 'Reassure', cost: 30, trust: 0.12, blurb: 'Officials on the streets, answering questions: trust here rises' },
  /** Share of a district's infected that testing isolates each second, at full trust. */
  isolateRate: 0.03,
  /** How much contact a curfew takes away, at full trust. */
  curfewCut: 0.5,
  evacuate: { name: 'Evacuate', cost: 40, trust: 0.08, blurb: 'Moves the healthy to shelters elsewhere: any hidden infection goes with them' },
  response: { name: 'Response team', cost: 40, blurb: 'A squad that hunts the dead here' },
  /** One building at a time: move its people to the nearest shelter with room, or board up its door. */
  evacuateHome: { name: 'Evacuate', cost: 5 },
  boardUp: { name: 'Board up', cost: 8, hpGain: 1 },
} as const;
