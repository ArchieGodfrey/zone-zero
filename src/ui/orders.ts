import { pointInPolygon } from '../map/geom.ts';
import type { Pt } from '../map/types.ts';
import { ABILITY, SQUAD } from '../sim/config.ts';
import { homeHeadcount } from '../sim/homes.ts';
import type { Sim } from '../sim/sim.ts';
import { scaleCost } from '../sim/types.ts';
import type { Controls, PendingOrder, UnitMode } from './controls.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import type { Squad, Vehicle } from '../sim/world.ts';
import { costHtml } from './dom.ts';
import { inContact } from '../sim/recruit.ts';
import { isCompact } from './compact.ts';

const REFRESH_MS = 300;
const ANCHOR_GAP_PX = 14;
const EDGE_PX = 12;

const PENDING_HINT: Record<PendingOrder, string> = {
  defend: 'Click where the squads should hold',
  supply: 'Click a building that produces supplies',
  'send-to': 'Click the shelter to send everyone in the area to',
  drive: 'Click where to drive. A bus collects residents from the homes around that spot',
  route: 'Click the building the supplies should go to',
};


/**
 * The orders card for a selection. For an area it floats just under the circled ground with big
 * directive buttons; for units alone it sits above the dock.
 */
export class OrderBar {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly controls: Controls;
  private readonly toScreen: (x: number, y: number) => { x: number; y: number };
  private html = '';
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim, controls: Controls, toScreen: (x: number, y: number) => { x: number; y: number }) {
    this.root = root;
    this.sim = sim;
    this.controls = controls;
    this.toScreen = toScreen;
    root.addEventListener('pointerdown', (e) => this.onAction(e));
  }

  update(force = false): void {
    // With units selected their orders take the dock's place at the bottom of the screen.
    const sel = this.controls.selection;
    const units = sel?.kind === 'group' && !sel.area && (sel.squads.some((s) => !s.dead) || sel.vehicles.some((v) => !v.dead));
    document.body.classList.toggle('units-mode', !!units && !this.controls.pending);
    const now = performance.now();
    if (force || now - this.refreshedAt >= REFRESH_MS) {
      this.refreshedAt = now;
      const html = this.render();
      this.root.hidden = html === '';
      if (html !== this.html) {
        this.html = html;
        this.root.innerHTML = html;
      }
    }
    this.position();
  }

  /** Keeps an area card pinned under its area as the camera moves. */
  private position(): void {
    const sel = this.controls.selection;
    // On a small screen the card sits above the dock: pinned under the area it would cover the map.
    const area = !this.controls.pending && sel?.kind === 'group' && !isCompact() ? sel.area : null;
    this.root.classList.toggle('anchored', area !== null);
    if (!area || this.root.hidden) {
      this.root.style.left = this.root.style.top = '';
      return;
    }
    const points = area.map(([x, y]) => this.toScreen(x, y));
    const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
    const bottom = Math.max(...points.map((p) => p.y)) + ANCHOR_GAP_PX;
    const w = this.root.offsetWidth;
    const h = this.root.offsetHeight;
    const left = Math.min(window.innerWidth - w / 2 - EDGE_PX, Math.max(w / 2 + EDGE_PX, cx));
    const top = Math.min(window.innerHeight - h - 120, Math.max(EDGE_PX, bottom));
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
  }

  private render(): string {
    const pending = this.controls.pending;
    const sel = this.controls.selection;
    const tool = this.controls.tool;
    if (tool === 'patrol' || tool === 'corridor') {
      const stops = this.controls.route.length;
      return `<div class="hint">Click each stop${stops ? ` (${stops} so far)` : ''}, then finish <span class="hint-actions">${stops ? '<button class="primary" data-order="finish">Finish ⏎</button>' : ''}<button data-order="cancel">Cancel</button></span></div>`;
    }
    if (tool === 'fallback') return '<div class="hint">Drag the line to fall back to. It is built, and paid for, only when zombies come near <span class="hint-actions"><button data-order="cancel">Cancel</button></span></div>';
    if (tool === 'area') return '<div class="hint">Drag a circle over the area <span class="hint-actions"><button data-order="cancel">Cancel</button></span></div>';
    if (pending) {
      const carsOnly = pending === 'drive' && sel?.kind === 'group' && sel.vehicles.every((v) => v.kind === 'car');
      const hint = carsOnly ? 'Click where it should patrol: it drives there, then circles the streets around it' : PENDING_HINT[pending];
      return `<div class="hint">${hint} <span class="hint-actions"><button data-order="cancel">Cancel</button></span></div>`;
    }
    if (sel?.kind !== 'group') return '';
    const w = this.sim.world;
    const squads = sel.squads.filter((s) => !s.dead);
    const sections: string[] = [];

    if (sel.area) {
      const area = sel.area;
      // Only what someone has seen: the rest of the area is still fog.
      const street = w.civilians.filter((c) => !c.dead && pointInPolygon(c.x, c.y, area) && w.visible[w.grid.cellAt(c.x, c.y)] === 1);
      const homes = w.homes.filter((h) => h.active && !h.breached && w.explored[h.cell] && homeHeadcount(h) > 0 && pointInPolygon(h.x, h.y, area));
      const residents = homes.reduce((n, h) => n + homeHeadcount(h), 0);
      const reachable = homes.filter((h) => inContact(w, h)).length + street.filter((c) => inContact(w, c)).length;
      sections.push(`<header class="summary"><b>This area</b> ${residents} survivors in ${homes.length} homes · ${street.length} on the street
        <button class="link close" data-order="close" aria-label="Close">✕</button></header>
        <div class="actions"><button class="primary" data-order="invite" ${reachable ? '' : 'disabled'} data-tip="${reachable ? 'Everyone your units can reach here sets out for your nearest settlement' : 'Send units into the area first: someone has to reach them'}">Invite everyone here to join you</button></div>
        ${this.planning()}`);
    }
    const vehicles = sel.vehicles.filter((v) => !v.dead);
    if (squads.length + vehicles.length) sections.push(this.unitOrders(squads, vehicles));
    return sections.join('');
  }

  /**
   * Everything the selected units can do. Move is what a click on the map does; Escort, Patrol,
   * Gather and Scout set them to a standing job instead.
   */
  private unitOrders(squads: Squad[], vehicles: Vehicle[]): string {
    const counts = new Map<string, number>();
    if (squads.length) counts.set(squads.length > 1 ? 'squads' : 'squad', squads.length);
    for (const v of vehicles) counts.set(VEHICLE_TEXT[v.kind].name, (counts.get(VEHICLE_TEXT[v.kind].name) ?? 0) + 1);
    const label = [...counts].map(([name, n]) => `${n} ${name.toLowerCase()}`).join(' · ');
    const mode = this.controls.unitMode;
    const fighters = squads.length > 0 || vehicles.some((v) => v.kind !== 'bus' && v.kind !== 'lorry');
    const pickers = squads.length > 0 || vehicles.some((v) => v.kind === 'car');
    const modes: [string, string, string, string, boolean][] = [
      ['move', '➜', 'Move', 'Click the map to send them there (the default)', true],
      ['escort', '⛨', 'Escort', 'Then click a person: they follow the group until it reaches a shelter or home. Hovering over people also offers it', fighters],
      ['patrol', '↻', 'Patrol', 'Then click to place the circle they patrol (drag to size it): squads hunt inside it, cars circle its streets', fighters],
      ['gather', '⬚', 'Gather', 'Collect every discovered find, nearest first, then come back', pickers],
      ['scout', '◎', 'Scout', 'Keep exploring the nearest unseen ground, turning up supplies and zombies', fighters],
    ];
    const buttons = modes
      .filter((m) => m[4])
      .map(([id, icon, name, tip]) => `<button data-mode="${id}" class="mode${mode === id ? ' active' : ''}" data-tip="${tip}"><i>${icon}</i>${name}</button>`)
      .join('');
    const extra: string[] = [];
    if (squads.length) {
      const refund = scaleCost(this.sim.squadCost, SQUAD.disbandRefund * squads.length);
      extra.push(`<button data-order="supply" data-tip="Then click a building with supplies: they carry what it can spare to the nearest base until told otherwise.">Supply run…</button>`);
      extra.push(`<button data-order="disband" data-tip="Send them home and get half the cost back.">Disband ${costHtml(refund)}</button>`);
    }
    return `<div class="units"><span class="label">${label}</span><div class="modes">${buttons}</div>${extra.join('')}
      <button class="link close" data-order="close" data-tip="Done: back to the build and units dock (Esc or right-click)">✕</button></div>`;
  }

  /** The area's planning options, for whatever has been unlocked. */
  private planning(): string {
    const sim = this.sim;
    const buttons: string[] = [];
    if (sim.unlocked('sectors')) buttons.push(`<button data-order="sector" data-tip="Name this area as a sector: set its squads' stance together and watch it get cleared.">Make it a sector</button>`);
    if (sim.unlocked('vaccinate')) buttons.push(`<button data-order="vaccinate" data-tip="Everyone within ${ABILITY.vaccinate.radius} m of the middle becomes immune.">Vaccinate ${costHtml(ABILITY.vaccinate.cost)}</button>`);
    return buttons.length ? `<div class="planning"><span class="label">Plans</span>${buttons.join('')}</div>` : '';
  }

  private onAction(e: PointerEvent): void {
    const button = (e.target as HTMLElement).closest('button');
    const sel = this.controls.selection;
    const order = button?.dataset.order;
    if (order === 'finish') return this.controls.finishRoute();
    if (order === 'cancel') return this.controls.cancel();
    if (!button || sel?.kind !== 'group') return;
    if (order === 'close') {
      this.controls.select(null);
    } else if (order === 'disband') {
      this.sim.disbandSquads(sel.squads);
      this.controls.select(sel.area || sel.vehicles.length ? { ...sel, squads: [] } : null);
    } else if (button.dataset.mode) {
      this.controls.setUnitMode(button.dataset.mode as UnitMode);
    } else if (order === 'invite' && sel.area) {
      const area = sel.area;
      const w = this.sim.world;
      this.sim.invite(
        w.homes.filter((h) => h.active && w.explored[h.cell] && pointInPolygon(h.x, h.y, area)),
        w.civilians.filter((c) => !c.dead && pointInPolygon(c.x, c.y, area)),
      );
    } else if (order === 'sector' && sel.area) {
      if (this.sim.addSector(sel.area, 'hunt')) this.controls.select(null);
    } else if (order === 'vaccinate' && sel.area) {
      const c = centre(sel.area);
      if (this.sim.use('vaccinate', c.x, c.y)) this.controls.select(null);
    } else if (order === 'defend' || order === 'supply' || order === 'send-to' || order === 'drive') {
      this.controls.beginPending(order);
    }
    this.update(true);
  }
}

const centre = (area: Pt[]) => ({ x: area.reduce((t, p) => t + p[0], 0) / area.length, y: area.reduce((t, p) => t + p[1], 0) / area.length });

/** A circle of ground as a polygon, for "this home and its neighbours". */
export function circle(x: number, y: number, r: number, points = 24): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    out.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return out;
}
