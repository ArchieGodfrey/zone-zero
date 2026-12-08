import type { World } from '../../core/world.ts';
import { MEASURES } from '../measures/config.ts';
import { patrolsIn, squadsFor, startCost } from '../measures/queries.ts';
import type { Scientist } from '../scientists/types.ts';
import type { Squad } from '../squads/types.ts';
import { WARDS } from '../wards/config.ts';
import type { Job, Queued, Unit } from './types.ts';

export const unitFor = (job: Job): Unit => (job.kind === 'scientist' ? 'scientist' : 'squad');

/** The queue for one kind of unit, first in first. */
export const queueOf = (w: World, unit: Unit): Queued[] => w.dispatch.queue.filter((q) => unitFor(q.job) === unit);

export const sameJob = (a: Job, b: Job): boolean => JSON.stringify(a) === JSON.stringify(b);

export const isQueued = (w: World, job: Job): boolean => w.dispatch.queue.some((q) => sameJob(q.job, job));

/** Units a job takes: one, or a district's worth of patrols for a curfew or quarantine. */
export function unitsFor(w: World, job: Job): number {
  if (job.kind !== 'measure') return 1;
  const d = w.city.districts[job.district];
  return Math.max(0, squadsFor(w, d) - patrolsIn(w, d).length);
}

/** What a job costs in funds, paid when it is sent. */
export function jobCost(w: World, job: Job): number {
  switch (job.kind) {
    case 'scientist':
      return 0;
    case 'quarantine-home':
      return WARDS.cost;
    case 'terminate':
      return MEASURES.terminate.cost;
    case 'team':
      return MEASURES.teams[job.team].cost;
    case 'measure':
      return startCost(w, w.city.districts[job.district], job.measure);
  }
}

/** A scientist out who can be re-routed: on the way to a home or sampling, not bringing samples back. */
export const reroutableScientists = (w: World): Scientist[] =>
  w.scientists.list.filter((s) => !s.dead && s.phase !== 'back').sort((a, b) => a.sentAt - b.sentAt);

/**
 * A squad out who can be re-routed: standing down first, then hunting or holding, longest-busy
 * first. Never a patrol, nor one with a household aboard or on its way to one.
 */
export const reroutableSquads = (w: World): Squad[] =>
  w.squads.list
    .filter((s) => !s.dead && s.patrol === null && s.ward === null && s.patients.length === 0 && s.collect === null && s.clear === null)
    .sort((a, b) => Number(b.returning) - Number(a.returning) || a.sentAt - b.sentAt);

/** What a job is, in a few words, for the lists and alerts. */
export function describeJob(w: World, job: Job): string {
  const at = (home: number) => w.places.describe(w.city.homes[home].x, w.city.homes[home].y);
  switch (job.kind) {
    case 'scientist':
      return `Samples ${at(job.home)}`;
    case 'quarantine-home':
      return `Quarantine team ${at(job.home)}`;
    case 'terminate':
      return `Terminate ${at(job.home)}`;
    case 'team':
      return `Team ${MEASURES.teams[job.team].name.toLowerCase()} to ${w.city.districts[job.district].name}`;
    case 'measure':
      return `${MEASURES.standing[job.measure].name} in ${w.city.districts[job.district].name} (${unitsFor(w, job)} ${unitsFor(w, job) === 1 ? 'squad' : 'squads'})`;
  }
}

/** Where a job is, to fly to. */
export function jobAt(w: World, job: Job): { x: number; y: number } {
  return 'home' in job ? w.city.homes[job.home] : w.city.districts[job.district];
}
