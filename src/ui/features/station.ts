import type { Sim } from '../../game/sim.ts';
import { clockIn, MINUTES_PER_SECOND } from '../../game/core/clock.ts';
import { cureMod } from '../../game/features/cure/queries.ts';
import { reported } from '../../game/features/infection/queries.ts';
import { TRANSPORT } from '../../game/features/transport/config.ts';
import { catchment, isStationShut, nextDeparture } from '../../game/features/transport/queries.ts';
import type { StationMode } from '../../game/features/transport/types.ts';
import { esc, percent, pinAbove, render } from '../dom.ts';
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
      render(this.root, this.html(id));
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
    const m = w.measures.byDistrict[d.id];
    const shut = isStationShut(w, id);
    const next = nextDeparture(w, id, shut);
    const sick = s.boarding?.filter((p) => p.ill !== null).length ?? 0;
    const when =
      next.state === 'boarding'
        ? `<b class="${sick ? 'danger' : 'warn'}">Boarding: leaves in ${Math.ceil(next.seconds)}s</b>`
        : next.state === 'suspended'
          ? '<span class="muted">Suspended while the illness is investigated</span>'
          : next.state === 'shut'
          ? `<span class="muted">No services${s.mode === 'closed' ? ': closed' : ': quarantined'}</span>`
          : `in ${clock(next.seconds)}`;
    const aboard = s.boarding ? `<dt>Aboard</dt><dd class="${sick ? 'danger' : ''}">${s.boarding.length}${sick ? ` · ${sick} visibly sick` : ''}</dd>` : '';
    const hold = sick
      ? `<button class="measure wide primary-measure danger-measure" data-hold><b>Hold the ${vehicle(line.kind)}</b><span>Take the ${sick === 1 ? 'sick passenger' : `${sick} sick`} off and home, confirmed, before it leaves.<small class="trust-cost">Trust in ${esc(d.name)} −${percent(spec.holdTrust)}</small></span></button>`
      : '';
    const around = catchment(w, id)
      .map((c) => {
        const r = reported(w, c);
        const known = [r.sick ? `<b class="danger">${r.sick} confirmed</b>` : '', r.turned ? `<b class="danger">${r.turned} turned</b>` : '', r.unwell ? `<b class="warn">${r.unwell} unwell, untested</b>` : ''].filter(Boolean).join(' · ');
        const state = r.share !== null ? (r.share > 0 ? `<b class="danger">${percent(r.share)} infected</b>` : '<b class="good">Tested clear</b>') : known || '<span class="muted">Untested</span>';
        return `<dt>${esc(c.name)}${c.id === d.id ? ' <small class="muted">(most travellers)</small>' : ''}</dt><dd>${state}</dd>`;
      })
      .join('');
    const hidden = Math.round(Math.min(1, spec.screenHidden * cureMod(w, 'screening')) * 100);
    const drain = ((spec.closeTrust * 100 * 60) / MINUTES_PER_SECOND).toFixed(0);
    const ignoredAt = m.trust > spec.ignoreBelow ? ` · ignored around ${clockIn(w, (m.trust - spec.ignoreBelow) / spec.closeTrust)}` : '';
    const mode = (k: StationMode, name: string, blurb: string, cost: string) =>
      `<button class="measure wide ${s.mode === k ? 'pressed' : ''}" data-mode="${k}"><b>${name}</b><span>${blurb}</span><em>${cost}</em></button>`;
    const modes =
      mode('open', 'Open', `Nobody is checked. +${spec.departureAuthority} authority a departure.`, s.mode === 'open' ? 'On' : '') +
      mode('screen', 'Screen passengers', `Stops everyone visibly sick and about ${hidden}% of hidden carriers.<small class="trust-cost">${spec.screenCost} authority a departure, a test kit a passenger (${Math.floor(w.testing.kits)} kits)</small>`, s.mode === 'screen' ? 'On' : '') +
      mode('closed', 'Close', `No services. Trust here falls ${drain}% an hour; below ${percent(spec.ignoreBelow)}, people ignore it.<small class="trust-cost">Trust now ${percent(m.trust)}${s.mode === 'closed' ? ignoredAt : ''}</small>`, s.mode === 'closed' ? 'On' : '');
    const warning = s.ignored
      ? `<p class="danger"><b>The closure is being ignored.</b> Trust in ${esc(d.name)} is too low: services run unscreened. Screen instead, or win trust back.</p>`
      : '';
    return `<header><h2>${esc(line.name)}</h2><button class="close" data-close aria-label="Close">×</button></header>
      <p class="danger-note">${line.kind === 'bus' ? 'Buses' : 'Trains'} in and out of the city. If anyone carrying the virus leaves, the city is lost.</p>
      <dl><dt>Next departure</dt><dd>${when}</dd>${aboard}${s.caught ? `<dt>Stopped from leaving</dt><dd>${s.caught}</dd>` : ''}</dl>
      ${warning}${hold}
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

  update(w: Sim['world'], picked: number | null, toScreen: (x: number, y: number) => { x: number; y: number }): void {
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
      const status = next.state === 'suspended' ? 'suspended' : next.state === 'boarding' ? `leaves ${Math.ceil(next.seconds)}s` : next.state === 'shut' ? (s.mode === 'closed' ? 'closed' : 'quarantined') : clock(next.seconds);
      const icon = line.kind === 'bus' ? 'BUS' : line.kind === 'tube' ? 'U' : 'RAIL';
      const html = `<i>${icon}</i><span>${esc(line.name)}</span><b>${status}${s.mode === 'screen' && !shut ? ' · screening' : s.ignored ? ' · closure ignored' : ''}</b>`;
      if (pin.innerHTML !== html) pin.innerHTML = html;
      pin.className = `station-pin ${s.mode} ${shut ? 'shut' : ''} ${sick ? 'alarm' : ''} ${s.ignored ? 'ignored' : ''} ${picked === id ? 'picked' : ''}`;
      const p = toScreen(line.stop.x, line.stop.y);
      const off = p.x < -50 || p.y < -50 || p.x > window.innerWidth + 50 || p.y > window.innerHeight + 50;
      pin.hidden = off;
      if (!off) pin.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
    });
  }
}
