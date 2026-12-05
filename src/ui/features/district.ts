import type { Sim } from '../../game/sim.ts';
import { peopleIn } from '../../game/features/city/queries.ts';
import type { District } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { isCured, isLab, labStatus } from '../../game/features/cure/queries.ts';
import { reported } from '../../game/features/infection/queries.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { measuresOf } from '../../game/features/measures/queries.ts';
import type { MeasureId } from '../../game/features/measures/types.ts';
import { esc, percent, render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;
const STANDING: MeasureId[] = ['testing', 'checkpoints', 'curfew', 'quarantine'];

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
      if (b.dataset.fortify !== undefined) sim.apply({ kind: 'fortify', district: d });
      if (b.dataset.reassure !== undefined) sim.apply({ kind: 'reassure', district: d });
      if (b.dataset.evacuateHome !== undefined && selection.building?.kind === 'home') sim.apply({ kind: 'evacuate-home', home: selection.building.id });
      if (b.dataset.boardUp !== undefined && selection.building) sim.apply({ kind: 'board-up', building: selection.building });
      if (b.dataset.openLab !== undefined && selection.building?.kind === 'shelter') sim.apply({ kind: 'open-lab', shelter: selection.building.id });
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

  /** The selected home or shelter, with what can be done for it, above its district. */
  private buildingHtml(): string {
    const w = this.sim.world;
    const b = this.selection.building;
    if (!b) return '';
    const auth = w.measures.authority;
    const board = MEASURES.boardUp;
    if (b.kind === 'home') {
      const h = w.city.homes[b.id];
      const people = h.residents + h.infected;
      const ev = MEASURES.evacuateHome;
      return `<section class="building"><h3>Home</h3>
        <p>${h.breached ? '<b class="danger">Broken into</b>' : `${people} inside · door ${Math.ceil(h.hp)}/${h.maxHp}`}</p>
        ${h.breached || people === 0 ? '' : `<div class="measures two">
          <button class="measure" data-evacuate-home ${auth < ev.cost ? 'disabled' : ''} data-tip="Move them to the nearest shelter with room. Untested, any infected go too."><b>${ev.name}</b><span>To a shelter</span><em>${ev.cost}</em></button>
          <button class="measure" data-board-up ${auth < board.cost ? 'disabled' : ''} data-tip="The door holds out twice as long."><b>${board.name}</b><span>Stronger door</span><em>${board.cost}</em></button></div>`}</section>`;
    }
    const s = w.city.shelters[b.id];
    const lab =
      s.kind !== 'hospital' || s.overrun
        ? ''
        : isLab(w, s)
          ? `<p class="${labStatus(w, s) ? 'danger' : 'good'}">Lab: ${esc(labStatus(w, s) ?? 'working')}</p>`
          : `<div class="measures one"><button class="measure primary-measure" data-open-lab ${auth < CURE.openLab.cost ? 'disabled' : ''} data-tip="Turns samples into a cure while this district is under control"><b>Open a lab</b><span>Research the cure here</span><em>${CURE.openLab.cost}</em></button></div>`;
    return `<section class="building"><h3>${esc(s.name)}</h3>${lab}
      <p>${s.overrun ? '<b class="danger">Overrun</b>' : `${s.occupants + s.infected} / ${s.capacity} sheltering · doors ${Math.ceil(s.hp)}/${s.maxHp}`}</p>
      ${s.overrun ? '' : `<div class="measures two"><button class="measure" data-board-up ${auth < board.cost ? 'disabled' : ''} data-tip="The doors hold out twice as long."><b>${board.name}</b><span>Stronger doors</span><em>${board.cost}</em></button></div>`}</section>`;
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
        : `<b class="${r.share > CURE.controlBelow ? 'danger' : 'good'}">${percent(r.share)} infected</b> <span class="muted">(${m.testing ? 'tested' : 'surveillance estimate'})</span>`;
    const standing = STANDING.map((id) => {
      const spec = MEASURES.standing[id];
      const on = m[id];
      const cost = on ? `${spec.perSecond}/s` : `${spec.start}`;
      return `<button class="measure ${on ? 'on' : ''}" data-measure="${id}" data-on="${on ? 0 : 1}" ${!on && authority < spec.start ? 'disabled' : ''} data-tip="${esc(spec.blurb)}">
        <b>${spec.name}</b><span>${on ? 'On · lift' : 'Order'}</span><em>${cost}</em></button>`;
    }).join('');
    const ev = MEASURES.evacuate;
    const rt = MEASURES.response;
    const fo = MEASURES.fortify;
    const re = MEASURES.reassure;
    const homes = w.city.homes.filter((h) => h.district === d.id && !h.breached && h.residents + h.infected > 0).length;
    const fortifyCost = Math.ceil(homes * fo.perHome);
    const hospitals = w.city.shelters.filter((s) => s.district === d.id && s.kind === 'hospital');
    return `${this.buildingHtml()}<header><h2>${esc(d.name)}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <dl>
        <dt>Reported cases</dt><dd>${r.cases}</dd>
        <dt>Infection</dt><dd>${infection}</dd>
        <dt>People</dt><dd>${(people.healthy + people.infected).toLocaleString()}</dd>
        <dt>Trust</dt><dd><span class="bar ${m.trust < MEASURES.unrestBelow ? 'danger' : ''}"><i style="width:${percent(m.trust)}"></i></span> ${percent(m.trust)}</dd>
        ${hospitals.length ? `<dt>Hospitals</dt><dd>${hospitals.map((h) => esc(h.name) + (h.overrun ? ' (overrun)' : isLab(w, h) ? ' (lab)' : '')).join(', ')}</dd>` : ''}
      </dl>
      <h3>Standing measures</h3>
      <div class="measures two">${standing}</div>
      <h3>Act now</h3>
      <div class="measures two">
        <button class="measure" data-evacuate ${authority < ev.cost ? 'disabled' : ''} data-tip="${esc(ev.blurb)}"><b>${ev.name}</b><span>Once</span><em>${ev.cost}</em></button>
        <button class="measure" data-response ${authority < rt.cost ? 'disabled' : ''} data-tip="${esc(rt.blurb)}"><b>${rt.name}</b><span>Once</span><em>${rt.cost}</em></button>
        <button class="measure" data-fortify ${homes === 0 || authority < fortifyCost ? 'disabled' : ''} data-tip="${esc(fo.blurb)}"><b>${fo.name}</b><span>${homes} homes</span><em>${fortifyCost}</em></button>
        <button class="measure" data-reassure ${authority < re.cost ? 'disabled' : ''} data-tip="${esc(re.blurb)}"><b>${re.name}</b><span>+trust</span><em>${re.cost}</em></button>
      </div>
      <p class="hint">Measures work as well as people here trust you. Curfews and quarantines wear that trust down while they run.</p>`;
  }
}
