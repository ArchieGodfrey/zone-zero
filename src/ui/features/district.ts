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
import { coveredByQuarantine, evacueesLeft, fatigue, measuresOf, startCost, testTeams, testTeamsFree, trustDrain } from '../../game/features/measures/queries.ts';
import type { MeasureId } from '../../game/features/measures/types.ts';
import { esc, percent, render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;

/** Trust a second, as percentage points an in-game hour: the clock players watch. */
const rate = (perSecond: number) => `${((perSecond * 100 * 60) / MINUTES_PER_SECOND).toFixed(0)}% an hour`;

const STANDING: MeasureId[] = ['testing', 'curfew', 'quarantine'];

/**
 * The district panel: what is known about the selected district and how far its people trust
 * you, and its standing measures, which run until lifted. One-off orders live in the Army tab.
 */
export class DistrictPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private refreshedAt = 0;
  /** Folded to a tab on the right edge: it stays folded as other districts are picked. */
  private minimised = false;

  constructor(root: HTMLElement, sim: Sim, selection: Selection) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    root.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-autolift-row]');
      if (row && !(e.target as HTMLElement).closest('button') && selection.district !== null) {
        sim.apply({ kind: 'auto-lift', district: selection.district, measure: row.dataset.autoliftRow as MeasureId, below: null });
        this.refreshedAt = 0;
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      const district = selection.district;
      if (!b || b.disabled || district === null) return;
      const d = b.dataset;
      if (d.autolift) sim.apply({ kind: 'auto-lift', district, measure: d.autolift as MeasureId, below: Number(d.below) });
      if (d.measure) sim.apply({ kind: 'measure', district, measure: d.measure as MeasureId, on: d.on === '1' });
      if (d.close !== undefined) selection.clear();
      if (d.minimise !== undefined) this.minimised = !this.minimised;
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
    const d = this.sim.world.city.districts[id];
    this.root.classList.toggle('minimised', this.minimised);
    if (this.minimised) {
      const r = reported(this.sim.world, d);
      const flag = r.sick ? `<i class="flag confirmed">${r.sick}</i>` : r.unwell ? `<i class="flag unwell">${r.unwell}</i>` : '';
      render(this.root, `<button class="rail-tab" data-minimise aria-label="Open the district card" data-tip="Open the district card">${flag}<span>${esc(d.name)}</span><b>◂</b></button>`);
      return;
    }
    render(this.root, this.html(d));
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
    return `<header><h2>${esc(d.name)}</h2><span class="head-buttons"><button class="close" data-minimise aria-label="Fold away to the right" data-tip="Fold away to the right">▸</button><button class="close" data-close aria-label="Close">×</button></span></header>
      <dl>
        <dt>Confirmed sick</dt><dd class="${r.sick ? 'confirmed' : ''}" data-tip="Known cases: testing isolates them when they come in">${r.sick}</dd>
        <dt>Unwell, untested</dt><dd class="${r.unwell ? 'unwell' : ''}" data-tip="Showing symptoms nobody has confirmed: testing will">${r.unwell}</dd>
        <dt>Turned so far</dt><dd class="${r.turned ? 'danger' : ''}">${r.turned}</dd>
        <dt>Infection</dt><dd>${infection}</dd>
        <dt>People</dt><dd>${(p.healthy + p.infected + p.sick).toLocaleString()}</dd>
        <dt>Trust</dt><dd><span class="bar ${m.trust < MEASURES.unrestBelow ? 'danger' : ''}"><i style="width:${percent(m.trust)}"></i></span> ${percent(m.trust)}</dd>
        ${this.trustOutlook(d)}
      </dl>
      <h3>Standing measures</h3>
      ${this.standing(d)}`;
  }

  private standing(d: District): string {
    const w = this.sim.world;
    const m = measuresOf(w, d);
    const buttons = STANDING.map((id) => {
      const spec = MEASURES.standing[id];
      const on = m[id];
      if (coveredByQuarantine(w, d, id)) {
        const part = id === 'testing' ? 'Testers go door to door under the quarantine, without a test team' : 'Nobody goes out under the quarantine: contact is cut as a curfew would';
        return `<button class="measure wide covered" disabled><b>${spec.name}</b><span>${part}.</span><em>In the quarantine</em></button>`;
      }
      // What it does to trust, alongside whatever else already runs here.
      const drain = trustDrain(w, d, on ? undefined : id);
      const until = drain > 0 ? ` · ${on ? 'trust' : 'with it on, trust'} runs out around ${clockIn(w, m.trust / drain)}` : '';
      const cost = `<small class="trust-cost">Costs ${rate(spec.trust)} trust${until}</small>`;
      const start = startCost(w, d, id);
      const noTeam = id === 'testing' && !on && testTeamsFree(w) === 0;
      const team = id === 'testing' ? `<small class="trust-cost">Takes a test team: ${testTeamsFree(w)} of ${testTeams(w)} free${noTeam ? ' (lift testing elsewhere, or wait for a screening)' : ''}</small>` : '';
      const tired = on && fatigue(w, m, id) > 1.05 ? `<small class="trust-cost">People are tiring of it: wearing trust ${fatigue(w, m, id).toFixed(1)}× as fast as at first</small>` : '';
      const status = on ? (id === 'quarantine' && m.sealedAt === null ? `Quarantining… ${outAndAbout(w, d)} still out` : `On · ${spec.perSecond}/s`) : `Off · ${start} to start`;
      const auto = MEASURES.autoLiftAt
        .map((v) => `<button class="chip ${m.liftBelow[id] === v ? 'active' : ''}" data-autolift="${id}" data-below="${v}">${percent(v)}</button>`)
        .join('');
      return `<button class="measure wide ${on ? 'on' : ''}" data-measure="${id}" data-on="${on ? 0 : 1}" ${!on && (w.measures.authority < start || noTeam) ? 'disabled' : ''}>
        <b>${spec.name}</b><span>${esc(spec.blurb)}${cost}${team}${tired}</span><em>${status}</em></button>
        <div class="auto-lift ${m.liftBelow[id] === null ? '' : 'set'}" data-autolift-row="${id}" data-tip="Click a level to lift it automatically; click the rest of the row to stop"><span>Lift when trust falls to</span>${auto}</div>`;
    }).join('');
    return `${this.advice(d)}<div class="measures one">${buttons}</div>
      <p class="hint">These run until lifted, costing authority as they go; the less people trust you here, the more each costs to start. Curfews and quarantines wear trust down, and if it runs out people panic and flee.</p>`;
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
    const out: string[] = [];
    if (m.panicking) out.push(`<p class="advice danger"><b>Panic.</b> Trust is gone: people are fleeing into the districts around, carrying whatever they have. Fortify ${esc(d.name)} to hold them, or lift measures to win some trust back.</p>`);
    else if (m.lowWarned && m.fortifiedAt === null) out.push(`<p class="advice danger"><b>Trust almost gone.</b> At none, people panic and flee; only fortifying holds them.</p>`);
    if (m.evacuatingAt !== null) out.push(`<p class="advice"><b>Evacuating…</b> ${evacueesLeft(w, d).toLocaleString()} people are still to go to shelters elsewhere.</p>`);
    if (!m.quarantine) return out.join('');
    if (m.sealedAt === null) out.push('<p class="advice"><b>Quarantining…</b> Everyone is heading home; the border closes once they are in.</p>');
    else if (isClear(w, d)) out.push('<p class="advice good"><b>No cases left.</b> Testing came back clean: safe to lift the quarantine.</p>');
    else if (m.trust < TRANSPORT.breakout.trustBelow) out.push('<p class="advice danger"><b>The quarantine is leaking.</b> Trust is too low to hold it: carloads are breaking out.</p>');
    return out.join('');
  }
}
