import type { Sim } from '../../game/sim.ts';
import { cureMod, virusIdentified } from '../../game/features/cure/queries.ts';
import { reported } from '../../game/features/infection/queries.ts';
import { TRANSPORT } from '../../game/features/transport/config.ts';
import { catchment, closedByQuarantine, isStationShut, nextDeparture } from '../../game/features/transport/queries.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { districtIncome, testTeams, testTeamsFree } from '../../game/features/measures/queries.ts';
import type { StationMode } from '../../game/features/transport/types.ts';
import { costs, esc, percent, pinAbove, render, scrolling } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

const REFRESH_MS = 200;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const vehicle = (kind: string) => (kind === 'bus' ? 'bus' : 'train');

/**
 * A station's card, pinned over it: its timetable, where its travellers come from and what is known
 * there, and how it is run. Anyone leaving carrying the virus loses the city.
 */
export class StationCard {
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
      const id = selection.line;
      if (!b || b.disabled || id === null) return;
      if (b.dataset.mode) sim.apply({ kind: 'station', line: id, mode: b.dataset.mode as StationMode });
      if (b.dataset.hold !== undefined) sim.apply({ kind: 'hold', line: id });
      if (b.dataset.screen !== undefined) sim.apply({ kind: 'screen', line: id });
      if (b.dataset.close !== undefined) selection.line = null;
      this.refreshedAt = 0;
    });
  }

  update(toScreen: (x: number, y: number) => { x: number; y: number }): void {
    const id = this.selection.line;
    this.root.hidden = id === null;
    if (id === null) return;
    const w = this.sim.world;
    const line = w.transport.lines[id];
    const now = performance.now();
    if (now - this.refreshedAt >= REFRESH_MS) {
      this.refreshedAt = now;
      render(this.root, scrolling(this.html(id)));
    }
    const p = toScreen(line.stop.x, line.stop.y);
    pinAbove(this.root, p.x, p.y);
  }

  private html(id: number): string {
    const w = this.sim.world;
    const spec = TRANSPORT.stations;
    const line = w.transport.lines[id];
    const s = w.transport.stations[id];
    const d = w.city.districts[line.district];
    const shut = isStationShut(w, id);
    const next = nextDeparture(w, id, shut);
    const sick = s.boarding?.filter((p) => p.ill !== null).length ?? 0;
    const when =
      next.state === 'boarding'
        ? `<b class="${sick ? 'danger' : 'warn'}">Boarding: leaves in ${Math.ceil(next.seconds)}s</b>`
        : next.state === 'shut'
          ? `<span class="muted">No services${s.mode === 'closed' ? ': closed' : ': quarantined'}</span>`
          : `in ${clock(next.seconds)}`;
    const aboard = s.boarding ? `<dt>Aboard</dt><dd class="${sick ? 'danger' : ''}">${s.boarding.length}${sick ? ` · ${sick} visibly sick` : ''}</dd>` : '';
    const free = testTeamsFree(w);
    const hidden = Math.round(Math.min(1, spec.screenHidden * cureMod(w, 'screening')) * 100);
    const screen = s.boarding
      ? !virusIdentified(w)
        ? `<button class="measure wide covered" disabled><b>Screen this departure 🔒</b><span>Nothing to test for yet: the first samples back from a sick home identify the virus.</span><em>Locked</em></button>`
        : s.screened
        ? `<button class="measure wide pressed" disabled><b>Being screened</b><span>A test team is checking everyone aboard; it is busy until the ${vehicle(line.kind)} leaves.</span><em>✓</em></button>`
        : `<button class="measure wide ${s.risky ? 'primary-measure' : ''}" data-screen ${free === 0 ? 'disabled' : ''}><b>Screen this departure</b><span>Stops everyone visibly sick and about ${hidden}% of hidden carriers; holds it ${spec.screenSeconds}s.</span>${costs({ team: 1, short: free === 0, note: `${free} of ${testTeams(w)} free` })}</button>`
      : '';
    const hold = sick && !s.screened
      ? `<button class="measure wide danger-measure" data-hold><b>Hold the sick</b><span>Take the ${sick === 1 ? 'sick passenger' : `${sick} sick`} off and home, confirmed.</span>${costs({ authority: spec.holdTrust, where: d.name })}</button>`
      : '';
    const decide = s.boarding ? `<div class="measures one">${screen}${hold}</div>` : '';
    const around = catchment(w, id)
      .map((c) => {
        const r = reported(w, c);
        const known = [r.sick ? `<b class="danger">${r.sick} confirmed</b>` : '', r.turned ? `<b class="danger">${r.turned} turned</b>` : '', r.unwell ? `<b class="warn">${r.unwell} unwell, untested</b>` : ''].filter(Boolean).join(' · ');
        const state = r.share !== null ? (r.share > 0 ? `<b class="danger">${percent(r.share)} infected</b>` : '<b class="good">Tested clear</b>') : known || '<span class="muted">Untested</span>';
        return `<dt>${esc(c.name)}${c.id === d.id ? ' <small class="muted">(most travellers)</small>' : ''}</dt><dd>${state}</dd>`;
      })
      .join('');
    const lost = Math.round(districtIncome(w, d) * 60) - Math.round(districtIncome(w, d) * 60 * (s.mode === 'closed' || closedByQuarantine(w, id) ? 1 / (1 - MEASURES.stationCut) : 1 - MEASURES.stationCut));
    const mode = (k: StationMode, name: string, blurb: string, cost: string) =>
      `<button class="measure wide ${s.mode === k ? 'pressed' : ''}" data-mode="${k}"><b>${name}</b><span>${blurb}</span>${cost.startsWith('<') ? cost : `<em>${cost}</em>`}</button>`;
    const modes =
      mode('open', 'Open', `+$${spec.departureFunds} a departure. Screen the ones that worry you.`, s.mode === 'open' ? 'On' : '') +
      mode('closed', 'Close', `No services, but travellers still come and wait on the platform, passing it among themselves, and all board when it opens. Below ${percent(spec.ignoreBelow)} authority, people ignore it.`, s.mode === 'closed' ? 'On' : costs({ perMinute: Math.abs(lost), authority: spec.closeTrustAtOnce, where: d.name }));
    const quarantined = closedByQuarantine(w, id)
      ? `<p class="advice"><b>Closed by the quarantine.</b> No services run while ${esc(d.name)} is quarantined; travellers stay home.</p>`
      : '';
    const warning = s.ignored
      ? `<p class="danger"><b>The closure is being ignored.</b> Authority in ${esc(d.name)} is too low: services run again. Screen the departures, or win authority back.</p>`
      : '';
    const waiting = s.waiting.length ? `<dt>Waiting on the platform</dt><dd class="warn">${s.waiting.length}</dd>` : '';
    return `<header><h2>${esc(line.name)}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <p class="danger-note">${line.kind === 'bus' ? 'Buses' : 'Trains'} in and out of the city. If anyone carrying the virus leaves, the city is lost.</p>
      <dl><dt>Next departure</dt><dd>${when}</dd>${aboard}${waiting}${s.caught ? `<dt>Stopped from leaving</dt><dd>${s.caught}</dd>` : ''}</dl>
      ${quarantined}${warning}${decide}
      <h3>Travellers come from</h3><dl class="compact">${around}</dl>
      <div class="measures one">${modes}</div>`;
  }
}

/**
 * A pin over every station, so they can be found and picked: what it is doing, its countdown, and
 * a red alarm while someone visibly sick is aboard.
 */
export class StationPins {
  private readonly root: HTMLElement;
  private readonly pins: HTMLButtonElement[] = [];
  onPick: (id: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const pin = (e.target as HTMLElement).closest<HTMLElement>('[data-line]');
      if (pin) this.onPick(Number(pin.dataset.line));
    });
  }

  update(w: Sim['world'], picked: number | null, toScreen: (x: number, y: number) => { x: number; y: number }, far = false): void {
    w.transport.lines.forEach((line, id) => {
      let pin = this.pins[id];
      if (!pin) {
        pin = document.createElement('button');
        pin.className = 'station-pin';
        pin.dataset.line = String(id);
        this.root.append(pin);
        this.pins[id] = pin;
      }
      const s = w.transport.stations[id];
      const shut = isStationShut(w, id);
      const next = nextDeparture(w, id, shut);
      const sick = s.boarding?.some((p) => p.ill !== null) ?? false;
      const status = next.state === 'boarding' ? `leaves ${Math.ceil(next.seconds)}s` : next.state === 'shut' ? (s.mode === 'closed' ? 'closed' : 'quarantined') : clock(next.seconds);
      const icon = line.kind === 'bus' ? 'BUS' : line.kind === 'tube' ? 'U' : 'RAIL';
      const ask = s.risky && !s.screened;
      const how = s.screened ? ' · screening' : ask ? ' · decide' : s.ignored ? ' · closure ignored' : s.waiting.length ? ` · ${s.waiting.length} waiting` : '';
      const html = `<i>${icon}</i><span>${esc(line.name)}</span><b>${status}${how}</b>`;
      if (pin.innerHTML !== html) pin.innerHTML = html;
      pin.className = `station-pin ${s.mode} ${ask ? 'ask' : ''} ${shut ? 'shut' : ''} ${sick ? 'alarm' : ''} ${s.ignored ? 'ignored' : ''} ${picked === id ? 'picked' : ''} ${far && picked !== id ? 'far' : ''}`;
      const p = toScreen(line.stop.x, line.stop.y);
      const off = p.x < -50 || p.y < -50 || p.x > window.innerWidth + 50 || p.y > window.innerHeight + 50;
      pin.hidden = off;
      if (!off) pin.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
    });
  }
}

/**
 * Every departure in the city, soonest first, over the district card: folded, the next one and
 * how many want a decision; opened, each station's, with what needs attention marked. Picking one
 * opens its station.
 */
export class Timetable {
  private readonly root: HTMLElement;
  private open = false;
  private refreshedAt = 0;
  onPick: (id: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const row = t.closest<HTMLElement>('[data-line]');
      if (row) this.onPick(Number(row.dataset.line));
      else if (t.closest('[data-toggle]')) this.open = !this.open;
      this.refreshedAt = 0;
    });
  }

  update(w: Sim['world'], picked: number | null): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    this.root.hidden = w.transport.lines.length === 0 || w.status === 'briefing';
    if (this.root.hidden) return;
    const rows = w.transport.lines
      .map((line, id) => {
        const s = w.transport.stations[id];
        const next = nextDeparture(w, id, isStationShut(w, id));
        const sick = s.boarding?.some((p) => p.ill !== null) ?? false;
        const ask = s.risky && !s.screened;
        const flag = sick ? '<i class="tt-flag danger">Sick aboard</i>' : ask ? '<i class="tt-flag warn">Decide</i>' : s.screened ? '<i class="tt-flag good">Screening</i>' : s.ignored ? '<i class="tt-flag warn">Closure ignored</i>' : '';
        const when = next.state === 'boarding' ? `Leaves ${Math.ceil(next.seconds)}s` : next.state === 'shut' ? (s.mode === 'closed' ? 'Closed' : 'Quarantined') : clock(next.seconds);
        const order = next.state === 'shut' ? Infinity : next.seconds;
        return { id, line, flag, when, order, attention: sick || ask, boarding: next.state === 'boarding' };
      })
      .sort((a, b) => a.order - b.order);
    const attention = rows.filter((r) => r.attention).length;
    const first = rows[0];
    const head = `<button class="tt-head" data-toggle aria-expanded="${this.open}"><span><b>Departures${attention ? ` <i class="tt-flag warn">${attention} to decide</i>` : ''}</b><small>Next: ${esc(first.line.name)} · <b>${first.when.toLowerCase()}</b></small></span><em>${this.open ? '▴' : '▾'}</em></button>`;
    const list = this.open
      ? `<ul class="tt-list">${rows
          .map(
            (r) =>
              `<li><button class="tt-row ${r.attention ? 'attention' : ''} ${picked === r.id ? 'picked' : ''}" data-line="${r.id}"><i>${r.line.kind === 'bus' ? 'BUS' : r.line.kind === 'tube' ? 'U' : 'RAIL'}</i><span>${esc(r.line.name)}</span>${r.flag}<b class="${r.boarding ? 'warn' : ''}">${r.when}</b></button></li>`,
          )
          .join('')}</ul>`
      : '';
    this.root.classList.toggle('open', this.open);
    render(this.root, head + list);
  }
}
