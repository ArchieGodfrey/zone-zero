import type { Sim } from '../../game/sim.ts';
import { peopleIn } from '../../game/features/city/queries.ts';
import type { District } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { isCured } from '../../game/features/cure/queries.ts';
import { reported } from '../../game/features/infection/queries.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { measuresOf } from '../../game/features/measures/queries.ts';
import type { MeasureId } from '../../game/features/measures/types.ts';
import { esc, percent, render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;
const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];

/**
 * The district panel: what is known about the selected district, how far its people trust you,
 * and the measures you can take there.
 */
export class DistrictPanel {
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
      const d = selection.district;
      if (!b || b.disabled || d === null) return;
      if (b.dataset.measure) sim.apply({ kind: 'measure', district: d, measure: b.dataset.measure as MeasureId, on: b.dataset.on === '1' });
      if (b.dataset.evacuate !== undefined) sim.apply({ kind: 'evacuate', district: d });
      if (b.dataset.response !== undefined) sim.apply({ kind: 'response', district: d });
      if (b.dataset.close !== undefined) selection.clear();
      this.refreshedAt = 0;
    });
  }

  update(): void {
    const id = this.selection.district;
    this.root.hidden = id === null;
    if (id === null) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    render(this.root, this.html(this.sim.world.city.districts[id]));
  }

  private html(d: District): string {
    const w = this.sim.world;
    const m = measuresOf(w, d);
    const r = reported(w, d);
    const people = peopleIn(w, d);
    const authority = w.measures.authority;
    const infection = isCured(w, d)
      ? '<b class="good">Cured</b>'
      : r.share === null
        ? '<span class="muted">Untested: the true infection is unknown</span>'
        : `<b class="${r.share > CURE.controlBelow ? 'danger' : 'good'}">${percent(r.share)} infected</b> <span class="muted">(tested)</span>`;
    const standing = STANDING.map((id) => {
      const spec = MEASURES.standing[id];
      const on = m[id];
      const cost = on ? `${spec.perSecond}/s` : `${spec.start}`;
      return `<button class="measure ${on ? 'on' : ''}" data-measure="${id}" data-on="${on ? 0 : 1}" ${!on && authority < spec.start ? 'disabled' : ''} data-tip="${esc(spec.blurb)}">
        <b>${spec.name}</b><span>${on ? 'On · lift' : 'Order'}</span><em>${cost}</em></button>`;
    }).join('');
    const ev = MEASURES.evacuate;
    const rt = MEASURES.response;
    const hospitals = w.city.shelters.filter((s) => s.district === d.id && s.kind === 'hospital');
    return `<header><h2>${esc(d.name)}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <dl>
        <dt>Reported cases</dt><dd>${r.cases}</dd>
        <dt>Infection</dt><dd>${infection}</dd>
        <dt>People</dt><dd>${(people.healthy + people.infected).toLocaleString()}</dd>
        <dt>Trust</dt><dd><span class="bar ${m.trust < MEASURES.unrestBelow ? 'danger' : ''}"><i style="width:${percent(m.trust)}"></i></span> ${percent(m.trust)}</dd>
        ${hospitals.length ? `<dt>Hospitals</dt><dd>${hospitals.map((h) => esc(h.name) + (h.overrun ? ' (overrun)' : '')).join(', ')}</dd>` : ''}
      </dl>
      <h3>Measures</h3>
      <div class="measures">${standing}</div>
      <div class="measures">
        <button class="measure" data-evacuate ${authority < ev.cost ? 'disabled' : ''} data-tip="${esc(ev.blurb)}"><b>${ev.name}</b><span>Once</span><em>${ev.cost}</em></button>
        <button class="measure" data-response ${authority < rt.cost ? 'disabled' : ''} data-tip="${esc(rt.blurb)}"><b>${rt.name}</b><span>Once</span><em>${rt.cost}</em></button>
      </div>
      <p class="hint">Measures work as well as people here trust you. Curfews and quarantines wear that trust down while they run.</p>`;
  }
}
