import { pointInPolygon } from '../map/geom.ts';
import type { Pt } from '../map/types.ts';
import { SQUAD } from '../sim/config.ts';
import { directiveAtCell } from '../sim/directives.ts';
import { homeHeadcount } from '../sim/homes.ts';
import type { Sim } from '../sim/sim.ts';
import { DIRECTIVES, scaleCost, type Directive } from '../sim/types.ts';
import type { Controls, PendingOrder } from './controls.ts';
import { costHtml } from './dom.ts';

const REFRESH_MS = 300;
const ANCHOR_GAP_PX = 14;
const EDGE_PX = 12;

const PENDING_HINT: Record<PendingOrder, string> = {
  army: 'Click where the Army should act',
  defend: 'Click where the squads should hold',
  supply: 'Click a building that produces supplies',
  'send-to': 'Click the shelter to send everyone in the area to',
  drive: 'Click where to drive. A bus collects residents from the homes around that spot',
};

/** The big directive buttons shared by the area card and the home inspector. */
export const DIRECTIVE_CHOICES: { id: Directive | 'send-to'; icon: string; label: string; effect: string }[] = [
  { id: 'stay', icon: '⌂', label: 'Stay home', effect: 'Calm and quiet; homes are weak if attacked' },
  { id: 'shelter', icon: '⛨', label: 'Go to shelter', effect: 'Walk to the nearest open shelter' },
  { id: 'send-to', icon: '➜', label: 'Send to…', effect: 'Then click one shelter for them all' },
  { id: 'evacuate', icon: '⇱', label: 'Evacuate', effect: 'Leave through your checkpoints; raises panic' },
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
    const area = !this.controls.pending && sel?.kind === 'group' ? sel.area : null;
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
    if (pending) {
      const carsOnly = pending === 'drive' && sel?.kind === 'group' && sel.vehicles.every((v) => v.kind === 'car');
      const hint = carsOnly ? 'Click where it should patrol: it drives there, then circles the streets around it' : PENDING_HINT[pending];
      return `<div class="hint">${hint} · <kbd>Esc</kbd> to cancel</div>`;
    }
    if (sel?.kind !== 'group') return '';
    const w = this.sim.world;
    const squads = sel.squads.filter((s) => !s.dead);
    const cars = sel.vehicles.filter((v) => !v.dead && v.kind === 'car').length;
    const buses = sel.vehicles.filter((v) => !v.dead && v.kind === 'bus').length;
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
        <button class="link clear" data-directive="clear" data-tip="Remove this area's order: they follow the zone-wide directive again.">Clear the area order</button>`);
    }
    const units: string[] = [];
    if (squads.length) units.push(`${squads.length} squad${squads.length > 1 ? 's' : ''}`);
    if (cars) units.push(`${cars} patrol car${cars > 1 ? 's' : ''}`);
    if (buses) units.push(`${buses} bus${buses > 1 ? 'es' : ''}`);
    if (units.length) {
      const buttons: string[] = [];
      if (squads.length) {
        const refund = scaleCost(this.sim.squadCost, SQUAD.disbandRefund * squads.length);
        buttons.push(
          `<button data-order="defend" data-tip="Then click where they should hold. They hunt within 120 m of it.">Defend here…</button>`,
          `<button data-order="supply" data-tip="Then click a producing building. They ferry its stock to the nearest base until told otherwise.">Supply run…</button>`,
          `<button data-order="disband" data-tip="Send them home and get half the cost back.">Disband ${costHtml(refund)}</button>`,
        );
      }
      if (cars + buses) {
        buttons.push(
          `<button data-order="drive" data-tip="Then click a spot. Cars drive there and scout; a bus loads residents from nearby homes and shuttles them out through a checkpoint or the cordon.">Drive to…</button>`,
        );
      }
      sections.push(`<div class="units"><span class="label">${units.join(' · ')}</span>${buttons.join('')}</div>`);
    }
    return sections.join('');
  }

  private onAction(e: PointerEvent): void {
    const button = (e.target as HTMLElement).closest('button');
    const sel = this.controls.selection;
    if (!button || sel?.kind !== 'group') return;
    const order = button.dataset.order;
    const directive = button.dataset.directive;
    const units = sel.squads.some((s) => !s.dead) || sel.vehicles.some((v) => !v.dead);
    if (order === 'close') {
      this.controls.select(null);
    } else if (order === 'disband') {
      this.sim.disbandSquads(sel.squads);
      this.controls.select(sel.area || sel.vehicles.length ? { ...sel, squads: [] } : null);
    } else if (order === 'defend' || order === 'supply' || order === 'send-to' || order === 'drive') {
      this.controls.beginPending(order);
    } else if (directive && sel.area) {
      this.sim.setAreaDirective(sel.area, directive === 'clear' ? null : (directive as Directive));
      // The order is given; with nobody else selected there is nothing left to do here.
      this.controls.select(units ? { ...sel, area: null } : null);
    }
    this.update(true);
  }
}

/** A circle of ground as a polygon, for "this home and its neighbours". */
export function circle(x: number, y: number, r: number, points = 24): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2;
    out.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return out;
}
