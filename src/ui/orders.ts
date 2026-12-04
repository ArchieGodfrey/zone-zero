import { pointInPolygon } from '../map/geom.ts';
import type { Pt } from '../map/types.ts';
import { ABILITY, SQUAD } from '../sim/config.ts';
import { directiveAtCell } from '../sim/directives.ts';
import { homeHeadcount } from '../sim/homes.ts';
import type { Sim } from '../sim/sim.ts';
import { DIRECTIVES, scaleCost, type Directive } from '../sim/types.ts';
import type { Controls, PendingOrder, UnitMode } from './controls.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import type { Squad, Vehicle } from '../sim/world.ts';
import { costHtml } from './dom.ts';
import { isCompact } from './compact.ts';
import { recordUndo } from './undo.ts';

const REFRESH_MS = 300;
/** A contingency plan on an area trips when zombies come this far beyond its edge. */
const PLAN_REACH_M = 60;
const ANCHOR_GAP_PX = 14;
const EDGE_PX = 12;

const PENDING_HINT: Record<PendingOrder, string> = {
  army: 'Click where the Army should act',
  defend: 'Click where the squads should hold',
  supply: 'Click a building that produces supplies',
  'send-to': 'Click the shelter to send everyone in the area to',
  drive: 'Click where to drive. A bus collects residents from the homes around that spot',
  route: 'Click the building the supplies should go to',
};

/** The big directive buttons shared by the area card and the home inspector. */
export const DIRECTIVE_CHOICES: { id: Directive | 'send-to'; icon: string; label: string; effect: string }[] = [
  { id: 'normal', icon: '☼', label: 'Carry on', effect: 'Everyday life: people run errands to the shops and back' },
  { id: 'stay', icon: '⌂', label: 'Stay home', effect: 'Nobody goes out; homes are weak if attacked' },
  { id: 'shelter', icon: '⛨', label: 'Go to shelter', effect: 'Walk to the nearest open shelter' },
  { id: 'send-to', icon: '➜', label: 'Send to…', effect: 'Then click one shelter for them all' },
];

export function directiveButtons(current: Directive | null, attribute: string, withSendTo: boolean): string {
  return `<div class="directive-grid">${DIRECTIVE_CHOICES.filter((c) => withSendTo || c.id !== 'send-to')
    .map((c) => {
      const data = c.id === 'send-to' ? 'data-order="send-to"' : `${attribute}="${c.id}"`;
      return `<button ${data} class="d-${c.id}${c.id === current ? ' current' : ''}"><i>${c.icon}</i><b>${c.label}</b><span>${c.effect}</span></button>`;
    })
    .join('')}</div>`;
}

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
      const people = w.civilians.filter((c) => pointInPolygon(c.x, c.y, area)).length;
      let homes = 0;
      let residents = 0;
      const votes = new Map<Directive, number>();
      for (const h of w.homes) {
        if (!h.active || h.breached || !pointInPolygon(h.x, h.y, area)) continue;
        homes++;
        residents += homeHeadcount(h);
        const d = directiveAtCell(w, h.cell);
        votes.set(d, (votes.get(d) ?? 0) + 1);
      }
      const current = homes > 0 ? DIRECTIVES.reduce((a, b) => ((votes.get(a) ?? 0) >= (votes.get(b) ?? 0) ? a : b)) : null;
      sections.push(`<header class="summary"><b>This area</b> ${homes} homes · ${residents} residents · ${people} on the street
        <button class="link close" data-order="close" aria-label="Close">✕</button></header>
        ${directiveButtons(current, 'data-directive', true)}
        <button class="link clear" data-directive="clear" data-tip="Lift this area's order: residents go back to staying at home.">Clear the area order</button>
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
    if (sim.unlocked('contingency')) {
      buttons.push(
        `<button data-order="plan-shelter" data-tip="A plan that waits: the moment zombies come within ${PLAN_REACH_M} m of this area, everyone in it goes to shelter.">Shelter when zombies near</button>`,
        `<button data-order="plan-stay" data-tip="A plan that waits: the moment zombies come within ${PLAN_REACH_M} m of this area, everyone in it goes indoors and stays there.">Stay home when zombies near</button>`,
      );
    }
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
    const directive = button.dataset.directive;
    const units = sel.squads.some((s) => !s.dead) || sel.vehicles.some((v) => !v.dead);
    if (order === 'close') {
      this.controls.select(null);
    } else if (order === 'disband') {
      this.sim.disbandSquads(sel.squads);
      this.controls.select(sel.area || sel.vehicles.length ? { ...sel, squads: [] } : null);
    } else if (button.dataset.mode) {
      this.controls.setUnitMode(button.dataset.mode as UnitMode);
    } else if (order === 'sector' && sel.area) {
      if (this.sim.addSector(sel.area, 'hunt')) this.controls.select(null);
    } else if (order === 'vaccinate' && sel.area) {
      const c = centre(sel.area);
      if (this.sim.use('vaccinate', c.x, c.y)) this.controls.select(null);
    } else if ((order === 'plan-shelter' || order === 'plan-stay') && sel.area) {
      const c = centre(sel.area);
      const r = Math.max(...sel.area.map(([x, y]) => Math.hypot(x - c.x, y - c.y))) + PLAN_REACH_M;
      const directive: Directive = order === 'plan-shelter' ? 'shelter' : 'stay';
      const label = `${directive === 'shelter' ? 'Shelter' : 'Stay home'} ${this.sim.world.places.describe(c.x, c.y)} when zombies come near`;
      if (this.sim.addPlan({ kind: 'threat', x: c.x, y: c.y, radius: r }, { kind: 'directive', polygon: sel.area, directive, target: -1 }, label)) {
        this.sim.world.say('info', 'good', `Planned: ${label}`, c);
        this.controls.select(null);
      }
    } else if (order === 'defend' || order === 'supply' || order === 'send-to' || order === 'drive') {
      this.controls.beginPending(order);
    } else if (directive && sel.area) {
      const area = sel.area;
      const before = this.sim.snapshotArea(area);
      this.sim.setAreaDirective(area, directive === 'clear' ? null : (directive as Directive));
      recordUndo('area order', () => this.sim.restoreArea(before));
      // The order is given; with nobody else selected there is nothing left to do here.
      this.controls.select(units ? { ...sel, area: null } : null);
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
