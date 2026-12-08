import type { TeamId } from '../measures/types.ts';

/** Something waiting for a scientist or squads to be free. */
export type Job =
  | { kind: 'scientist'; home: number }
  | { kind: 'quarantine-home'; home: number }
  | { kind: 'terminate'; home: number }
  | { kind: 'team'; district: number; team: TeamId }
  | { kind: 'measure'; district: number; measure: 'curfew' | 'quarantine' };

export type Unit = 'scientist' | 'squad';

export interface Queued {
  id: number;
  job: Job;
  /** When it was queued: first in, first out. */
  at: number;
  /** Told the player it could not be paid for when its turn came: said once. */
  unpaid: boolean;
}

export interface DispatchState {
  queue: Queued[];
}
