import type { World } from '../../game/core/world.ts';
import { jobCost, queueOf, reroutableScientists, reroutableSquads, sameJob, unitFor, unitsFor } from '../../game/features/dispatch/queries.ts';
import type { Job } from '../../game/features/dispatch/types.ts';
import { scientistsReady } from '../../game/features/scientists/queries.ts';
import { squadsReady } from '../../game/features/squads/queries.ts';
import type { Sim } from '../../game/sim.ts';
import { esc } from '../dom.ts';

/** Whether a job has the units it needs free now. */
export function canSendNow(w: World, job: Job): boolean {
  return (unitFor(job) === 'scientist' ? scientistsReady(w) : squadsReady(w)) >= unitsFor(w, job);
}

/**
 * Instead of a button that cannot be pressed for want of a scientist or squads: queue the job for
 * the next one free, or prioritise it, re-routing the one busy longest. Once queued, its place in
 * line, with prioritise and cancel.
 */
export function jobButtons(w: World, job: Job): string {
  const unit = unitFor(job);
  const name = unit === 'scientist' ? 'scientist' : unitsFor(w, job) > 1 ? 'squads' : 'squad';
  const data = esc(JSON.stringify(job));
  const free = unit === 'scientist' ? scientistsReady(w) : squadsReady(w);
  const busy = unit === 'scientist' ? reroutableScientists(w).length : reroutableSquads(w).length;
  const canPrioritise = free + busy >= unitsFor(w, job) && w.measures.funds >= jobCost(w, job);
  const line = queueOf(w, unit);
  const k = line.findIndex((q) => sameJob(q.job, job));
  const cost = jobCost(w, job);
  const prioritise = `<button class="measure" data-prioritise="${data}" ${canPrioritise ? '' : 'disabled'}><b>Prioritise</b><span>${canPrioritise ? `Re-routes the ${name} busy longest${unit === 'scientist' ? '; their calls left go back in the queue' : ''}` : `No ${name} out can be broken off`}</span><em>${cost ? `$${cost}` : 'Now'}</em></button>`;
  if (k >= 0) {
    return `<div class="measures two job-queued"><button class="measure pressed" data-unqueue="${line[k].id}"><b>Queued · ${k + 1} of ${line.length}</b><span>Goes to the next ${name} free${cost ? `, paid $${cost} when sent` : ''}. Click to cancel</span><em>✕</em></button>${prioritise}</div>`;
  }
  return `<div class="measures two"><button class="measure" data-queue="${data}"><b>Queue</b><span>Goes to the next ${name} free${cost ? `, paid $${cost} when sent` : ''}${line.length ? ` · ${line.length} ahead` : ''}</span><em>Wait</em></button>${prioritise}</div>`;
}

/** Handles a click on a queue, prioritise, cancel or to-the-front button; true if it was one. */
export function onJobClick(sim: Sim, target: HTMLElement): boolean {
  const b = target.closest<HTMLButtonElement>('[data-queue], [data-prioritise], [data-unqueue], [data-queue-first]');
  if (!b || b.disabled) return false;
  const d = b.dataset;
  if (d.queue) sim.apply({ kind: 'queue', job: JSON.parse(d.queue) as Job });
  else if (d.prioritise) sim.apply({ kind: 'prioritise', job: JSON.parse(d.prioritise) as Job });
  else if (d.unqueue) sim.apply({ kind: 'unqueue', id: Number(d.unqueue) });
  else if (d.queueFirst) sim.apply({ kind: 'queue-first', id: Number(d.queueFirst) });
  return true;
}
