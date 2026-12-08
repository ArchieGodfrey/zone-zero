import type { Sim } from '../../game/sim.ts';
import { isUnlocked } from '../../game/features/squads/queries.ts';
import { isQueued } from '../../game/features/dispatch/queries.ts';
import { canSendNow, jobButtons, onJobClick } from './jobs.ts';
import { confirmedIn, headcount, isKnownCase } from '../../game/features/city/queries.ts';
import type { Home } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { knowsTurning } from '../../game/features/cure/queries.ts';
import { INFECTION } from '../../game/features/infection/config.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { scientistFor, scientistNearby, scientistsLeft, scientistsReady, wasSampled } from '../../game/features/scientists/queries.ts';
import { nearestHospital } from '../../game/features/wards/api.ts';
import { WARDS } from '../../game/features/wards/config.ts';
import { wardTeamFor } from '../../game/features/wards/queries.ts';
import { esc, pinAbove, render, scrolling } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const duration = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return t < 60 ? `${t}s` : `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, '0')}s`;
};

/**
 * A home with sick people in it, as a card pinned over its roof: how long they have been ill, how
 * long they have left once the labs know, and what to do about it.
 */
export class HomePanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim, selection: Selection) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    root.addEventListener('click', (e) => {
      if (onJobClick(sim, e.target as HTMLElement)) {
        this.refreshedAt = 0;
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const id = selection.home;
      if (!b || b.disabled || id === null) return;
      if (b.dataset.scientist !== undefined) sim.apply({ kind: 'scientist', home: id });
      if (b.dataset.stop !== undefined) sim.apply({ kind: 'scientist-stop', scientist: Number(b.dataset.stop), home: id });
      if (b.dataset.terminate !== undefined) sim.apply({ kind: 'terminate', home: id });
      if (b.dataset.quarantine !== undefined) sim.apply({ kind: 'quarantine-home', home: id });
      if (b.dataset.close !== undefined) selection.clear();
      this.refreshedAt = 0;
    });
  }

  /** Keeps the card pinned over its home's roof as the view moves. */
  update(toScreen: (x: number, y: number) => { x: number; y: number }): void {
    // A wrecked home has nothing left to act on: its card closes.
    if (this.selection.home !== null && this.sim.world.city.homes[this.selection.home].breached) this.selection.home = null;
    const id = this.selection.home;
    this.root.hidden = id === null;
    if (id === null) return;
    const h = this.sim.world.city.homes[id];
    const now = performance.now();
    if (now - this.refreshedAt >= REFRESH_MS) {
      this.refreshedAt = now;
      render(this.root, scrolling(this.html(h)));
    }
    const p = toScreen(h.x, h.y);
    pinAbove(this.root, p.x, p.y);
  }

  private html(h: Home): string {
    const w = this.sim.world;
    const d = w.city.districts[h.district];
    const auth = w.measures.funds;
    const people = headcount(h);
    const sick = h.ill.length;
    const confirmed = confirmedIn(h);
    const unwell = sick - confirmed + h.suspect;
    const longest = sick ? Math.max(...h.ill.map((i) => w.t - i.since)) : h.suspect ? w.t : 0;
    // Nobody turns before the grace period ends, whatever their own clock says.
    const soonest = sick ? Math.max(Math.min(...h.ill.map((i) => i.turnsAt)), INFECTION.graceSeconds) - w.t : 0;
    const turns = !sick && !h.suspect
      ? '<span class="muted">Nobody sick now</span>'
      : sick && knowsTurning(w)
        ? `<b class="${soonest < 20 ? 'danger' : 'warn'}">First in ~${duration(soonest)}</b>`
        : `<span class="muted">Unknown: the labs need to study more samples (${Math.floor(w.cure.studied)} of ${CURE.knowTurningAfter})</span>`;
    const gone = h.breached || people === 0;
    const trustCost = (share: number) => `<small class="trust-cost">Authority in ${esc(d.name)} −${Math.round(share * 100)}%</small>`;
    const team = wardTeamFor(w, h);
    const clearing = w.squads.list.some((s) => !s.dead && s.clear === h.id);
    const killJob = { kind: 'terminate' as const, home: h.id };
    const terminate = clearing
      ? `<button class="measure wide pressed harsh" disabled><b>${MEASURES.terminate.name} ordered</b><span>A squad is on its way to clear it</span><em>✓</em></button>`
      : !gone && (!canSendNow(w, killJob) || isQueued(w, killJob))
        ? `<h4 class="job-head">Or terminate: every squad is out</h4>${jobButtons(w, killJob)}`
        : `<button class="measure wide harsh" data-terminate ${gone || auth < MEASURES.terminate.cost ? 'disabled' : ''}><b>Or terminate</b><span>A squad clears the house: everyone inside dies, sick or not.${trustCost(MEASURES.terminate.trust)}</span><em>${MEASURES.terminate.cost}</em></button>`;
    let actions: string;
    if (team) {
      const n = team.patients.length + team.carriers + team.household;
      const state = team.collect !== null ? 'On the way here' : `Driving ${n} ${n === 1 ? 'person' : 'people'} to ${esc(w.city.shelters[team.ward ?? 0]?.name ?? 'hospital')}`;
      actions = `<button class="measure wide pressed" disabled><b>Quarantine team sent</b><span>${state}</span><em>✓</em></button>`;
    } else if (isKnownCase(h) && !clearing) {
      const hospital = nearestHospital(w, h);
      const who = confirmed ? `the ${confirmed === 1 ? 'confirmed case' : `${confirmed} confirmed cases`} and their household` : `the household, ${people} ${people === 1 ? 'person' : 'people'}, traced from a positive test,`;
      const auto = isUnlocked(w, 'orders') ? '<small class="trust-cost">Standing orders will send one as soon as a squad is ready</small>' : '';
      const job = { kind: 'quarantine-home' as const, home: h.id };
      if (!gone && hospital && (!canSendNow(w, job) || isQueued(w, job))) actions = `<h4 class="job-head">Quarantine: every squad is out</h4>${jobButtons(w, job)}${terminate}`;
      else actions = `<button class="measure wide primary-measure" data-quarantine ${gone || !hospital || auth < WARDS.cost ? 'disabled' : ''}><b>Quarantine</b><span>A team takes ${who} to ${esc(hospital?.name ?? 'a hospital')} and holds them there. If one turns on the way, the team turns too.${trustCost(WARDS.trust)}${auto}</span><em>${WARDS.cost}</em></button>${terminate}`;
    } else if (clearing) {
      actions = terminate;
    } else {
      actions = this.scientist(h, gone);
    }
    const title = confirmed ? 'A sick household' : isKnownCase(h) ? 'A traced household' : 'An unwell household';
    return `<header><h2>${title}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <p class="muted">${esc(capital(w.places.describe(h.x, h.y)))}, ${esc(d.name)}</p>
      <dl>
        <dt>Confirmed sick</dt><dd class="${confirmed ? 'confirmed' : ''}">${confirmed}</dd>
        <dt>Unwell, untested</dt><dd class="${unwell ? 'unwell' : ''}">${unwell}</dd>
        <dt>Living here</dt><dd>${people}</dd>
        <dt>Sick for</dt><dd>${sick || h.suspect ? duration(longest) : '–'}</dd>
        <dt>Turns</dt><dd>${turns}</dd>
      </dl>
      <div class="measures one">
        ${actions}
      </div>`;
  }

  /** Before a case is confirmed: send a scientist for samples, or see how far along they are. */
  private scientist(h: Home, gone: boolean): string {
    const w = this.sim.world;
    const d = w.city.districts[h.district];
    const ready = scientistsReady(w);
    const coming = scientistFor(w, h);
    if (coming) {
      const k = coming.stops.indexOf(h.id) - coming.stop;
      const state = coming.phase === 'sampling' && k === 0 ? 'Taking samples here' : k === 0 ? 'On the way here' : `Calling here after ${k} more ${k === 1 ? 'stop' : 'stops'}`;
      return `<button class="measure wide pressed" disabled><b>Scientist sent</b><span>${state}</span><em>✓</em></button>`;
    }
    if (wasSampled(w, h)) {
      const test = w.scientists.testing.find((t) => t.home === h.id);
      const state = !test ? 'On the way to the hospital to be tested' : w.t < test.from ? 'Queued for testing at the hospital' : `Being tested at the hospital: ${Math.round(((w.t - test.from) / (test.until - test.from)) * 100)}%`;
      return `<button class="measure wide pressed" disabled><b>Samples taken</b><span>${state}</span><em>✓</em></button>`;
    }
    const nearby = scientistNearby(w, h);
    const job = { kind: 'scientist' as const, home: h.id };
    if (!gone && (!canSendNow(w, job) || isQueued(w, job))) return `${stopButton(nearby, gone, d.name)}<h4 class="job-head">Every scientist is out</h4>${jobButtons(w, job)}`;
    const send = `<button class="measure wide ${nearby ? '' : 'primary-measure'}" data-scientist ${gone || ready === 0 ? 'disabled' : ''}><b>${nearby ? 'Send another scientist' : 'Send a scientist'}</b><span>Samples it for the hospital to test.<small class="trust-cost">${ready ? `${ready} of ${scientistsLeft(w)} free` : 'All out: wait for one back'}</small></span><em>${ready ? '1 scientist' : 'None free'}</em></button>`;
    return stopButton(nearby, gone, d.name) + send;
  }
}

function stopButton(nearby: { id: number } | undefined | null, gone: boolean, district: string): string {
  return nearby
    ? `<button class="measure wide primary-measure" data-stop="${nearby.id}" ${gone ? 'disabled' : ''}><b>Add a stop</b><span>The scientist out in ${esc(district)} calls here too, back later.</span><em>Free</em></button>`
    : '';
}
