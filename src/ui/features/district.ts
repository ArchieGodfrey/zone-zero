import type { Sim } from '../../game/sim.ts';
import { peopleIn } from '../../game/features/city/queries.ts';
import type { District } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { isCured } from '../../game/features/cure/queries.ts';
import { isClear, reported } from '../../game/features/infection/queries.ts';
import { outAndAbout } from '../../game/features/transport/queries.ts';
import { clockIn, MINUTES_PER_SECOND } from '../../game/core/clock.ts';
import { TRANSPORT } from '../../game/features/transport/config.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { fortifyCost, measuresOf, trustDrain } from '../../game/features/measures/queries.ts';
import type { MeasureId, TeamId } from '../../game/features/measures/types.ts';
import { esc, percent, render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;

/** Trust a second, as percentage points an in-game hour: the clock players watch. */
const rate = (perSecond: number) => `${((perSecond * 100 * 60) / MINUTES_PER_SECOND).toFixed(0)}% an hour`;

const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];
const TEAMS: TeamId[] = ['foot', 'car', 'heli'];
type Tab = 'standing' | 'now';

/**
 * The district panel: what is known about the selected district and how far its people trust
 * you, then two tabs: standing measures that run until lifted, and things done now.
 */
export class DistrictPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private refreshedAt = 0;
  private tab: Tab = 'standing';

  constructor(root: HTMLElement, sim: Sim, selection: Selection) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const district = selection.district;
      if (!b || b.disabled || district === null) return;
      const d = b.dataset;
      if (d.tab) this.tab = d.tab as Tab;
      if (d.autolift) sim.apply({ kind: 'auto-lift', district, measure: d.autolift as MeasureId, below: d.below ? Number(d.below) : null });
      if (d.measure) sim.apply({ kind: 'measure', district, measure: d.measure as MeasureId, on: d.on === '1' });
      if (d.team) sim.apply({ kind: 'team', district, team: d.team as TeamId });
      if (d.act === 'evacuate' || d.act === 'fortify' || d.act === 'strike') sim.apply({ kind: d.act, district });
      if (d.close !== undefined) selection.clear();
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
    const p = peopleIn(w, d);
    const infection = isCured(w, d)
      ? '<b class="good">Cured</b>'
      : r.share === null
        ? '<span class="muted">Untested: hidden cases unknown</span>'
        : `<b class="${r.share > CURE.controlBelow ? 'danger' : 'good'}">${percent(r.share)} infected</b> <span class="muted">(tested)</span>`;
    return `<header><h2>${esc(d.name)}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <dl>
        <dt>Confirmed sick</dt><dd class="${r.sick ? 'confirmed' : ''}" data-tip="Known cases: testing isolates them when they come in">${r.sick}</dd>
        <dt>Unwell, untested</dt><dd class="${r.unwell ? 'unwell' : ''}" data-tip="Showing symptoms nobody has confirmed: testing will">${r.unwell}</dd>
        <dt>Turned so far</dt><dd class="${r.turned ? 'danger' : ''}">${r.turned}</dd>
        <dt>Infection</dt><dd>${infection}</dd>
        <dt>People</dt><dd>${(p.healthy + p.infected + p.sick).toLocaleString()}</dd>
        <dt>Trust</dt><dd><span class="bar ${m.trust < MEASURES.unrestBelow ? 'danger' : ''}"><i style="width:${percent(m.trust)}"></i></span> ${percent(m.trust)}</dd>
        ${this.trustOutlook(d)}
      </dl>
      <nav class="tabs">
        <button data-tab="standing" class="${this.tab === 'standing' ? 'active' : ''}">Standing measures</button>
        <button data-tab="now" class="${this.tab === 'now' ? 'active' : ''}">Act now</button>
      </nav>
      ${this.tab === 'standing' ? this.standing(d) : this.now(d)}`;
  }

  private standing(d: District): string {
    const w = this.sim.world;
    const m = measuresOf(w, d);
    const buttons = STANDING.map((id) => {
      const spec = MEASURES.standing[id];
      const on = m[id];
      // What it does to trust, alongside whatever else already runs here.
      const drain = trustDrain(w, d, on ? undefined : id);
      const until = drain > 0 ? ` · ${on ? 'trust' : 'with it on, trust'} runs out around ${clockIn(w, m.trust / drain)}` : '';
      const cost = `<small class="trust-cost">Costs ${rate(spec.trust)} trust${until}</small>`;
      const status = on ? (id === 'quarantine' && m.sealedAt === null ? `Quarantining… ${outAndAbout(w, d)} still out` : `Running · ${spec.perSecond}/s · lift`) : spec.start > 0 ? String(spec.start) : 'Start';
      const auto = [null, ...MEASURES.autoLiftAt]
        .map((v) => `<button class="chip ${m.liftBelow[id] === v ? 'active' : ''}" data-autolift="${id}" data-below="${v ?? ''}">${v === null ? 'Never' : percent(v)}</button>`)
        .join('');
      return `<button class="measure wide ${on ? 'on' : ''}" data-measure="${id}" data-on="${on ? 0 : 1}" ${!on && w.measures.authority < spec.start ? 'disabled' : ''}>
        <b>${spec.name}</b><span>${esc(spec.blurb)}${cost}</span><em>${status}</em></button>
        ${on ? `<div class="auto-lift"><span>Lift itself when trust falls below</span>${auto}</div>` : ''}`;
    }).join('');
    return `${this.advice(d)}<div class="measures one">${buttons}</div>
      <p class="hint">These run until lifted, costing authority as they go. Curfews and quarantines wear trust down; measures work only as well as people trust you.</p>`;
  }

  /** How fast trust is falling here, and how long until it is gone (or the quarantine leaks). */
  private trustOutlook(d: District): string {
    const w = this.sim.world;
    const m = measuresOf(w, d);
    const drain = trustDrain(w, d);
    if (drain <= 0) return '';
    const leak = m.quarantine && m.trust > TRANSPORT.breakout.trustBelow ? `; the quarantine starts leaking around ${clockIn(w, (m.trust - TRANSPORT.breakout.trustBelow) / drain)}` : '';
    return `<dd class="warn trust-outlook">Falling ${rate(drain)}: runs out around ${clockIn(w, m.trust / drain)}${leak}</dd>`;
  }

  /** What the district's state suggests, for the standing measures. */
  private advice(d: District): string {
    const w = this.sim.world;
    const m = measuresOf(w, d);
    if (!m.quarantine) return '';
    if (m.quarantine && m.sealedAt === null) return '<p class="advice"><b>Quarantining…</b> Everyone is heading home; the border closes once they are in.</p>';
    if (isClear(w, d)) return '<p class="advice good"><b>No cases left.</b> Testing came back clean: safe to lift the quarantine.</p>';
    if (m.trust < TRANSPORT.breakout.trustBelow) return '<p class="advice danger"><b>The quarantine is leaking.</b> Trust is too low to hold it: carloads are breaking out.</p>';
    return '';
  }

  private now(d: District): string {
    const w = this.sim.world;
    const auth = w.measures.authority;
    const a = MEASURES.actions;
    const f = fortifyCost(w, d);
    const teams = TEAMS.map((id) => {
      const t = MEASURES.teams[id];
      return `<button class="measure" data-team="${id}" ${auth < t.cost ? 'disabled' : ''} data-tip="${esc(t.blurb)}"><b>${t.name}</b><span>${esc(t.blurb)}</span><em>${t.cost}</em></button>`;
    }).join('');
    return `<h3>Send a response team</h3>
      <p class="hint">It hunts the dead in ${esc(d.name)}. You pay for how fast it gets there.</p>
      <div class="measures three">${teams}</div>
      <h3>Act</h3>
      <div class="measures one">
        <button class="measure wide" data-act="evacuate" ${auth < a.evacuate.cost ? 'disabled' : ''}><b>${a.evacuate.name}</b><span>${esc(a.evacuate.blurb)}<small class="trust-cost">Trust −${percent(a.evacuate.trust)} at once</small></span><em>${a.evacuate.cost}</em></button>
        <button class="measure wide" data-act="fortify" ${f.homes === 0 || auth < f.cost ? 'disabled' : ''}><b>${a.fortify.name}</b><span>${esc(a.fortify.blurb)} (${f.homes} homes)</span><em>${f.cost}</em></button>
        <button class="measure wide" data-act="strike" ${auth < a.strike.cost ? 'disabled' : ''}><b>${a.strike.name}</b><span>${esc(a.strike.blurb)}<small class="trust-cost">Trust −${percent(a.strike.trust)} at once if people die</small></span><em>${a.strike.cost}</em></button>
      </div>`;
  }
}
