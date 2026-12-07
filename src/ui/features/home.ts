import type { Sim } from '../../game/sim.ts';
import { confirmedIn, headcount } from '../../game/features/city/queries.ts';
import type { Home } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { knowsTurning } from '../../game/features/cure/queries.ts';
import { INFECTION } from '../../game/features/infection/config.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { SCIENTISTS } from '../../game/features/scientists/config.ts';
import { scientistFor, scientistNearby, wasSampled } from '../../game/features/scientists/queries.ts';
import { esc, pinAbove, render } from '../dom.ts';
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
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const id = selection.home;
      if (!b || b.disabled || id === null) return;
      if (b.dataset.scientist !== undefined) sim.apply({ kind: 'scientist', home: id });
      if (b.dataset.stop !== undefined) sim.apply({ kind: 'scientist-stop', scientist: Number(b.dataset.stop), home: id });
      if (b.dataset.terminate !== undefined) sim.apply({ kind: 'terminate', home: id });
      if (b.dataset.close !== undefined) selection.clear();
      this.refreshedAt = 0;
    });
  }

  /** Keeps the card pinned over its home's roof as the view moves. */
  update(toScreen: (x: number, y: number) => { x: number; y: number }): void {
    const id = this.selection.home;
    this.root.hidden = id === null;
    if (id === null) return;
    const h = this.sim.world.city.homes[id];
    const now = performance.now();
    if (now - this.refreshedAt >= REFRESH_MS) {
      this.refreshedAt = now;
      render(this.root, this.html(h));
    }
    const p = toScreen(h.x, h.y);
    pinAbove(this.root, p.x, p.y);
  }

  private html(h: Home): string {
    const w = this.sim.world;
    const d = w.city.districts[h.district];
    const auth = w.measures.authority;
    const people = headcount(h);
    const sick = h.ill.length;
    const confirmed = confirmedIn(h);
    const longest = sick ? Math.max(...h.ill.map((i) => w.t - i.since)) : 0;
    // Nobody turns before the grace period ends, whatever their own clock says.
    const soonest = sick ? Math.max(Math.min(...h.ill.map((i) => i.turnsAt)), INFECTION.graceSeconds) - w.t : 0;
    const turns = !sick
      ? '<span class="muted">Nobody sick now</span>'
      : knowsTurning(w)
        ? `<b class="${soonest < 20 ? 'danger' : 'warn'}">First in ~${duration(soonest)}</b>`
        : `<span class="muted">Unknown: the labs need to study more samples (${Math.floor(w.cure.studied)} of ${CURE.knowTurningAfter})</span>`;
    const coming = scientistFor(w, h);
    const nearby = coming ? undefined : scientistNearby(w, h);
    const clearing = w.squads.list.some((s) => !s.dead && s.clear === h.id);
    const gone = h.breached || people === 0;
    let scientist: string;
    if (coming) {
      const k = coming.stops.indexOf(h.id) - coming.stop;
      const state = coming.phase === 'sampling' && k === 0 ? 'Taking samples here' : k === 0 ? 'On the way here' : `Calling here after ${k} more ${k === 1 ? 'stop' : 'stops'}`;
      scientist = `<button class="measure wide pressed" disabled><b>Scientist sent</b><span>${state}</span><em>✓</em></button>`;
    } else if (wasSampled(w, h)) {
      scientist = `<button class="measure wide pressed" disabled><b>Samples taken</b><span>A scientist has been in: each home is sampled once</span><em>✓</em></button>`;
    } else {
      const send = `<button class="measure wide ${nearby ? '' : 'primary-measure'}" data-scientist ${gone || auth < SCIENTISTS.cost ? 'disabled' : ''}><b>${nearby ? 'Send another scientist' : 'Send a scientist'}</b><span>Drives from the nearest hospital by ambulance, goes in to take samples and drives them back. Safe inside unless the dead break in.</span><em>${SCIENTISTS.cost}</em></button>`;
      const stop = nearby
        ? `<button class="measure wide primary-measure" data-stop="${nearby.id}" ${gone || auth < SCIENTISTS.stopCost ? 'disabled' : ''}><b>Add a stop</b><span>The scientist already out in ${esc(d.name)} calls here too (${nearby.stops.length - nearby.stop} ${nearby.stops.length - nearby.stop === 1 ? 'call' : 'calls'} left): more samples, but back at the hospital later.</span><em>${SCIENTISTS.stopCost}</em></button>`
        : '';
      scientist = stop + send;
    }
    const terminate = clearing
      ? `<button class="measure wide pressed harsh" disabled><b>${MEASURES.terminate.name} ordered</b><span>A squad is on its way to clear it</span><em>✓</em></button>`
      : `<button class="measure wide harsh" data-terminate ${gone || auth < MEASURES.terminate.cost ? 'disabled' : ''}><b>${MEASURES.terminate.name}</b><span>A squad clears the house: everyone inside dies, sick or not.<small class="trust-cost">Trust in ${esc(d.name)} −${Math.round(MEASURES.terminate.trust * 100)}% at once</small></span><em>${MEASURES.terminate.cost}</em></button>`;
    const title = confirmed ? 'A sick household' : 'An unwell household';
    return `<header><h2>${title}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <p class="muted">${esc(capital(w.places.describe(h.x, h.y)))}, ${esc(d.name)}</p>
      <dl>
        <dt>Confirmed sick</dt><dd class="${confirmed ? 'confirmed' : ''}">${confirmed}</dd>
        <dt>Unwell, untested</dt><dd class="${sick - confirmed ? 'unwell' : ''}">${sick - confirmed}</dd>
        <dt>Living here</dt><dd>${people}</dd>
        <dt>Sick for</dt><dd>${sick ? duration(longest) : '–'}</dd>
        <dt>Turns</dt><dd>${turns}</dd>
      </dl>
      <div class="measures one">
        ${h.breached ? '<p class="danger"><b>Broken into.</b> Nobody is left here.</p>' : `${scientist}${terminate}`}
      </div>`;
  }
}
