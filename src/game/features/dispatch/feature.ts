import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { isKnownCase } from '../city/queries.ts';
import { sendTeam, setMeasure, terminate } from '../measures/feature.ts';
import { coveredByQuarantine } from '../measures/queries.ts';
import { sendScientist } from '../scientists/feature.ts';
import { scientistFor, scientistsReady, wasSampled } from '../scientists/queries.ts';
import { squadsReady } from '../squads/queries.ts';
import type { Scientist } from '../scientists/types.ts';
import type { Squad } from '../squads/types.ts';
import { quarantineHome } from '../wards/api.ts';
import { wardTeamFor } from '../wards/queries.ts';
import { describeJob, jobAt, jobCost, reroutableScientists, reroutableSquads, sameJob, unitFor, unitsFor } from './queries.ts';
import type { Job, Queued } from './types.ts';

/**
 * Jobs waiting for a scientist or squads: when there is none free, a job can be queued, and it
 * goes to the next one free, first in first out, paid for when it is sent. Or it can be
 * prioritised: the unit busy longest is re-routed to it now, and what it was doing goes back to
 * the front of the queue.
 */
export const dispatch: Feature = {
  name: 'dispatch',
  init(w) {
    w.dispatch = { queue: [] };
  },
  tick(w, dt) {
    if (Math.floor(w.t * 2) === Math.floor((w.t - dt) * 2)) return;
    for (const q of [...w.dispatch.queue]) {
      if (!w.dispatch.queue.includes(q)) continue;
      const why = stale(w, q.job);
      if (why) {
        drop(w, q, why);
        continue;
      }
      const free = unitFor(q.job) === 'scientist' ? scientistsReady(w) : squadsReady(w);
      if (free < unitsFor(w, q.job)) continue;
      if (w.measures.funds < jobCost(w, q.job)) {
        if (!q.unpaid) {
          q.unpaid = true;
          w.say('squad', 'warn', `Not enough funds to send the queued job: ${describeJob(w, q.job).toLowerCase()} needs ${jobCost(w, q.job)}. It waits.`, jobAt(w, q.job));
        }
        continue;
      }
      w.dispatch.queue.splice(w.dispatch.queue.indexOf(q), 1);
      if (!run(w, q.job)) w.note('squad', `The queued job could not go: ${describeJob(w, q.job).toLowerCase()}`, jobAt(w, q.job));
    }
  },
};

/** Puts a job at the back of its queue. */
export function queueJob(w: World, job: Job): boolean {
  if (w.dispatch.queue.some((q) => sameJob(q.job, job))) {
    w.note('squad', 'That is already queued');
    return false;
  }
  const why = stale(w, job);
  if (why) {
    w.note('squad', why);
    return false;
  }
  w.dispatch.queue.push({ id: w.newId(), job, at: w.t, unpaid: false });
  w.note('squad', `Queued: ${describeJob(w, job).toLowerCase()}`, jobAt(w, job));
  return true;
}

export function unqueue(w: World, id: number): boolean {
  const k = w.dispatch.queue.findIndex((q) => q.id === id);
  if (k < 0) return false;
  w.dispatch.queue.splice(k, 1);
  return true;
}

/** Moves a queued job to the front of its queue. */
export function queueFirst(w: World, id: number): boolean {
  const k = w.dispatch.queue.findIndex((q) => q.id === id);
  if (k < 0) return false;
  const [q] = w.dispatch.queue.splice(k, 1);
  w.dispatch.queue.unshift(q);
  return true;
}

/**
 * Sends a job now: with units free if there are, the rest re-routed from those busy longest. What
 * a re-routed scientist still had to do goes back to the front of the queue. Patrols are never
 * taken, nor squads with a household.
 */
export function prioritise(w: World, job: Job): boolean {
  const why = stale(w, job);
  if (why) {
    w.note('squad', why);
    return false;
  }
  if (w.measures.funds < jobCost(w, job)) {
    w.note('squad', `${describeJob(w, job)} needs ${jobCost(w, job)} funds`);
    return false;
  }
  const need = unitsFor(w, job);
  const scientist = unitFor(job) === 'scientist';
  const free = scientist ? scientistsReady(w) : squadsReady(w);
  const take = Math.max(0, need - free);
  const busy = scientist ? reroutableScientists(w) : reroutableSquads(w);
  if (busy.length < take) {
    w.note('squad', `Nothing to re-route: every ${scientist ? 'scientist' : 'squad'} out is on a job that cannot be broken off`);
    return false;
  }
  const using = busy.slice(0, take);
  const k = w.dispatch.queue.findIndex((q) => sameJob(q.job, job));
  if (k >= 0) w.dispatch.queue.splice(k, 1);
  if (scientist) for (const s of using as Scientist[]) requeueRounds(w, s);
  if (!run(w, job, using)) return false;
  return true;
}

/** A re-routed scientist's calls not yet made go back to the front of the queue, in order. */
function requeueRounds(w: World, s: Scientist): void {
  const from = s.stop + (s.phase === 'sampling' ? 1 : 0);
  const left = s.stops.slice(from).map((home): Queued => ({ id: w.newId(), job: { kind: 'scientist', home }, at: w.t, unpaid: false }));
  w.dispatch.queue.unshift(...left);
}

function run(w: World, job: Job, using: (Squad | Scientist)[] = []): boolean {
  switch (job.kind) {
    case 'scientist':
      return sendScientist(w, w.city.homes[job.home], using[0] as Scientist | undefined);
    case 'quarantine-home':
      return quarantineHome(w, w.city.homes[job.home], using[0] as Squad | undefined);
    case 'terminate':
      return terminate(w, w.city.homes[job.home], using[0] as Squad | undefined);
    case 'team':
      return sendTeam(w, w.city.districts[job.district], job.team, using[0] as Squad | undefined);
    case 'measure':
      return setMeasure(w, w.city.districts[job.district], job.measure, true, using as Squad[]);
  }
}

/** Why a job no longer needs doing, if it does not. */
function stale(w: World, job: Job): string | null {
  if (job.kind === 'measure') {
    const d = w.city.districts[job.district];
    const m = w.measures.byDistrict[d.id];
    if (m[job.measure]) return `${d.name} already has it`;
    if (coveredByQuarantine(w, d, job.measure)) return `${d.name} is quarantined`;
    return null;
  }
  if (job.kind === 'team') return null;
  const h = w.city.homes[job.home];
  if (h.breached) return 'That home has been broken into';
  if (job.kind === 'scientist') {
    if (scientistFor(w, h)) return 'A scientist is already on the way there';
    if (wasSampled(w, h)) return 'Samples from there are already being tested';
    if (isKnownCase(h)) return 'Already known there: send a quarantine team';
    return null;
  }
  if (wardTeamFor(w, h) || w.squads.list.some((s) => !s.dead && s.clear === h.id)) return 'A team is already on its way there';
  if (job.kind === 'quarantine-home' && !isKnownCase(h)) return 'Nobody known to carry it there any more';
  return null;
}

function drop(w: World, q: Queued, why: string): void {
  w.dispatch.queue.splice(w.dispatch.queue.indexOf(q), 1);
  w.note('squad', `Dropped from the queue: ${describeJob(w, q.job).toLowerCase()}. ${why}.`, jobAt(w, q.job));
}
