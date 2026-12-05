import type { Sim } from '../../game/sim.ts';
import { confirmedIn, headcount } from '../../game/features/city/queries.ts';
import type { Home } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { knowsTurning } from '../../game/features/cure/queries.ts';
import { INFECTION } from '../../game/features/infection/config.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { SCIENTISTS } from '../../game/features/scientists/config.ts';
import { esc, render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const duration = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return t < 60 ? `${t}s` : `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, '0')}s`;
};

/** A home with sick people in it: how long they have been ill, how long they have left once the labs know, and what to do about it. */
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
      if (b.dataset.terminate !== undefined) sim.apply({ kind: 'terminate', home: id });
      if (b.dataset.district !== undefined) selection.selectDistrict(sim.world.city.homes[id].district);
      if (b.dataset.close !== undefined) selection.clear();
      this.refreshedAt = 0;
    });
  }

  update(): void {
    const id = this.selection.home;
    this.root.hidden = id === null;
    if (id === null) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    render(this.root, this.html(this.sim.world.city.homes[id]));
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
    const coming = w.scientists.list.find((s) => s.home === h.id);
    const clearing = w.squads.list.some((s) => !s.dead && s.clear === h.id);
    const gone = h.breached || people === 0;
    const scientist = coming
      ? `<p class="good"><b>A scientist is ${coming.phase === 'out' ? 'on the way' : coming.phase === 'sampling' ? 'taking samples' : 'heading back with samples'}.</b></p>`
      : `<button class="measure wide primary-measure" data-scientist ${gone || auth < SCIENTISTS.cost ? 'disabled' : ''}><b>Send a scientist</b><span>Walks from the nearest hospital, takes samples for the labs and walks them back. The dead can catch them.</span><em>${SCIENTISTS.cost}</em></button>`;
    const terminate = clearing
      ? '<p class="danger"><b>A squad is on its way to clear it.</b></p>'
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
        <button class="measure wide" data-district><b>${esc(d.name)}</b><span>Open the district</span></button>
      </div>`;
  }
}
