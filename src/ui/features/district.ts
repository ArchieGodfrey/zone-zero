import type { Sim } from '../../game/sim.ts';
import { peopleIn } from '../../game/features/city/queries.ts';
import type { District } from '../../game/features/city/types.ts';
import { CURE } from '../../game/features/cure/config.ts';
import { isCured, virusIdentified } from '../../game/features/cure/queries.ts';
import { isClear, reported } from '../../game/features/infection/queries.ts';
import { outAndAbout } from '../../game/features/transport/queries.ts';
import { TRANSPORT } from '../../game/features/transport/config.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { zoningOrder, coveredByQuarantine, districtIncome, evacueesLeft, incomeKept, measuresOf, patrolsIn, squadsFor, startCost, testTeamsFree } from '../../game/features/measures/queries.ts';
import { isUnlocked, squadsReady } from '../../game/features/squads/queries.ts';
import type { MeasureId } from '../../game/features/measures/types.ts';
import { isQueued } from '../../game/features/dispatch/queries.ts';
import { jobButtons, onJobClick } from './jobs.ts';
import { costs, esc, fact, percent, render, wallet } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;
/** At or below this width there is room for one card at a time. */
const NARROW_PX = 760;

/** Authority a second, as a whole number a minute. */
const perMinute = (perSecond: number) => `${Math.round(perSecond * 60)}`;

const STANDING: MeasureId[] = ['curfew', 'testing', 'quarantine'];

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
  /** Whether the command menu is open: on a narrow screen there is room for it or this card. */
  menuOpen: () => boolean = () => false;
  /** Opening this card on a narrow screen folds the menu away. */
  onOpen: () => void = () => {};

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
      const district = selection.district;
      if (!b || b.disabled || district === null) return;
      const d = b.dataset;
      if (d.all) sim.apply({ kind: 'measure-all', measure: d.all as MeasureId, on: d.on === '1' });
      if (d.measure) sim.apply({ kind: 'measure', district, measure: d.measure as MeasureId, on: d.on === '1' });
      if (d.minimise !== undefined) {
        // Opening the tab on a narrow screen puts the other card away.
        if (this.minimised || window.innerWidth > NARROW_PX) this.minimised = !this.minimised;
        if (window.innerWidth <= NARROW_PX && !this.minimised) {
          Object.assign(selection, { home: null, hospital: null, line: null });
          this.onOpen();
        }
      }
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
    // On a narrow screen the menu, or a home, hospital or station card, takes the room: this one folds to its tab meanwhile.
    const s = this.selection;
    const folded = this.minimised || (window.innerWidth <= NARROW_PX && (s.home !== null || s.hospital !== null || s.line !== null || this.menuOpen()));
    this.root.classList.toggle('minimised', folded);
    if (folded) {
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
        ? 'Untested: hidden cases unknown'
        : `<b class="${r.share > CURE.controlBelow ? 'danger' : 'good'}">${percent(r.share)} infected</b> (tested)`;
    const people = (p.healthy + p.infected + p.sick).toLocaleString();
    return `<header><h2>${esc(d.name)}</h2><button class="close" data-minimise aria-label="Fold away to the right" data-tip="Fold away to the right">−</button></header>
      <p class="sub">${people} people · ${infection}</p>
      <div class="facts">
        ${fact(r.sick, 'Sick', 'confirmed', 'Confirmed cases: testing isolates them when they come in')}
        ${fact(r.unwell, 'Unwell', 'unwell', 'Showing symptoms nobody has confirmed: testing will')}
        ${fact(r.turned, 'Turned', 'confirmed', 'Turned into the dead so far')}
      </div>
      ${this.authority(d, m.trust)}
      <h3>Standing measures</h3>
      ${this.standing(d)}`;
  }

  /** The district's one bar, and what it earns because of it. */
  private authority(d: District, trust: number): string {
    const w = this.sim.world;
    const kept = incomeKept(w, d);
    const lost = kept < 0.999 ? ` · ${percent(1 - kept)} lost to measures` : '';
    return `<div class="meter" data-tip="At none, people panic and flee"><span>Authority</span><span class="bar ${trust < MEASURES.unrestBelow ? 'danger' : ''}"><i style="width:${percent(trust)}"></i></span><b>${percent(trust)}</b></div>
      <p class="sub" data-tip="Funds a minute: by its people, times your authority there, less what its measures cut">Earns +$${perMinute(districtIncome(w, d))}/min${lost}</p>`;
  }

  private standing(d: District): string {
    const w = this.sim.world;
    const m = measuresOf(w, d);
    const zoning = isUnlocked(w, 'zoning');
    const buttons = STANDING.map((id) => {
      const spec = MEASURES.standing[id];
      const on = m[id];
      if (coveredByQuarantine(w, d, id)) {
        const part = id === 'testing' ? 'Testers go door to door under the quarantine, without a test team' : 'The quarantine\'s squads keep everyone in: contact is cut as a curfew would';
        return `<button class="measure wide covered" disabled><b>${spec.name}</b><span>${part}.</span><em>In the quarantine</em></button>`;
      }
      if (m.evacuatingAt !== null) {
        return `<button class="measure wide covered" disabled><b>${spec.name}</b><span>Stopped while ${esc(d.name)} is evacuated: ${evacueesLeft(w, d).toLocaleString()} still to go.</span><em>Evacuating</em></button>`;
      }
      if (id === 'testing' && !virusIdentified(w)) {
        return `<button class="measure wide covered" disabled><b>${spec.name} 🔒</b><span>Nothing to test for yet: the first samples back from a sick home identify the virus.</span><em>Locked</em></button>`;
      }
      const start = startCost(w, d, id);
      const squads = squadsFor(w, d);
      const here = patrolsIn(w, d).length;
      const more = Math.max(0, squads - here);
      const short = id === 'testing' ? !on && testTeamsFree(w) === 0 : !on && more > squadsReady(w);
      const lose = Math.round(districtIncome(w, d) * 60) - Math.round(districtIncome(w, d, id) * 60);
      const price = on
        ? `<small class="trust-cost">${id === 'testing' ? 'A test team is here' : `${squads} ${squads === 1 ? 'squad' : 'squads'} patrolling: lose one and it ends`}</small>`
        : costs({ funds: start, perMinute: lose, squad: id === 'testing' ? 0 : more, team: id === 'testing' ? 1 : 0, short, authority: spec.trust, where: d.name })
      const status = on ? `<em>${id === 'quarantine' && m.sealedAt === null ? `Quarantining… ${outAndAbout(w, d)} still out` : 'On · lift'}</em>` : '';
      const group = zoningOrder(w, id);
      const lifting = w.measures.byDistrict.filter((x) => x[id]).length;
      const all = !zoning
        ? ''
        : on
          ? `<button class="chip all" data-all="${id}" data-on="0" data-tip="Lift it in every district">Lift in all ${lifting}</button>`
          : group.districts.length > 1
            ? `<button class="chip all" data-all="${id}" data-on="1" ${wallet.funds < group.cost ? 'disabled' : ''} data-tip="Zoning: ${esc(group.districts.map((x) => x.name).join(', '))}, as far as teams, squads and funds go">${spec.name} in all ${group.districts.length} with known cases · <b>$${group.cost}</b> <s>$${group.full}</s></button>`
            : '';
      const job = id === 'testing' ? null : { kind: 'measure' as const, district: d.id, measure: id };
      const queue = job && !on && (short || isQueued(w, job)) ? jobButtons(w, job) : '';
      return `<button class="measure wide ${on ? 'on' : ''}" data-measure="${id}" data-on="${on ? 0 : 1}" ${!on && (w.measures.funds < start || short) ? 'disabled' : ''}>
        <b>${spec.name}</b><span>${esc(spec.blurb)}${on ? price : ''}</span>${on ? status : price}</button>${queue}${all}`;
    }).join('');
    return `${this.advice(d)}<div class="measures one">${buttons}</div>
      <p class="hint">Lift a measure to free its team or squads for somewhere worse.</p>`;
  }

  /** What the district's state suggests, for the standing measures. */
  private advice(d: District): string {
    const w = this.sim.world;
    const m = measuresOf(w, d);
    const out: string[] = [];
    if (m.panicking) out.push(`<p class="advice danger"><b>Panic.</b> Authority is gone: people are fleeing into the districts around, carrying whatever they have. Fortify ${esc(d.name)} to hold them, or lift measures to win some authority back.</p>`);
    else if (m.lowWarned && m.fortifiedAt === null) out.push(`<p class="advice danger"><b>Authority almost gone.</b> At none, people panic and flee; only fortifying holds them.</p>`);
    if (m.evacuatingAt !== null) out.push(`<p class="advice"><b>Evacuating…</b> ${evacueesLeft(w, d).toLocaleString()} people are still to go to shelters elsewhere.</p>`);
    if (!m.quarantine) return out.join('');
    if (m.sealedAt === null) out.push('<p class="advice"><b>Quarantining…</b> Everyone is heading home; the border closes once they are in.</p>');
    else if (isClear(w, d)) out.push('<p class="advice good"><b>No cases left.</b> Testing came back clean: safe to lift the quarantine.</p>');
    else if (m.trust < TRANSPORT.breakout.trustBelow) out.push('<p class="advice danger"><b>The quarantine is leaking.</b> Authority is too low to hold it: carloads are breaking out.</p>');
    return out.join('');
  }
}

