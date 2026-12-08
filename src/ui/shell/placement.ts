import { squadsReady } from '../../game/features/squads/queries.ts';
import type { Point } from '../../game/core/types.ts';
import type { World } from '../../game/core/world.ts';
import type { Action } from '../../game/sim.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import { barricadeCost, fortifyTrust, isCutOff } from '../../game/features/measures/queries.ts';
import type { TeamId } from '../../game/features/measures/types.ts';
import { esc } from '../dom.ts';

/** An order waiting for a place: a district for most, a spot on the map for squads directed there. */
export type Order = { kind: 'team'; team: TeamId } | { kind: 'strike' } | { kind: 'evacuate' } | { kind: 'fortify' } | { kind: 'direct'; squads: number[] } | { kind: 'patrol'; squads: number[] };

const sameOrder = (a: Order | null, b: Order) =>
  a !== null && a.kind === b.kind && (a.kind !== 'team' || (b.kind === 'team' && a.team === b.team)) && (a.kind !== 'direct' || (b.kind === 'direct' && a.squads.join() === b.squads.join())) && (a.kind !== 'patrol' || (b.kind === 'patrol' && a.squads.join() === b.squads.join()));

const percent = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Orders are aimed like a strategy game's: pick the order, the cursor arms, the district (or spot)
 * under it lights up, and a click gives the order there. Esc or right-click lets go.
 */
export class Placement {
  order: Order | null = null;
  /** The district under the cursor while a district order is armed. */
  aim: number | null = null;
  /** The spot under the cursor while squads are being directed. */
  spot: Point | null = null;
  private readonly banner: HTMLElement;
  private readonly canvas: HTMLElement;
  private shown = '';

  constructor(banner: HTMLElement, canvas: HTMLElement) {
    this.banner = banner;
    this.canvas = canvas;
    banner.addEventListener('click', () => this.cancel());
  }

  /** Arms an order, or lets go of it if it was already armed. */
  arm(order: Order): void {
    if (sameOrder(this.order, order)) return this.cancel();
    this.order = order;
    this.aim = null;
    this.spot = null;
    this.show(null);
  }

  armed(order: Order): boolean {
    return sameOrder(this.order, order);
  }

  cancel(): void {
    this.order = null;
    this.aim = null;
    this.spot = null;
    this.show(null);
  }

  /** Follows the cursor: the district it is over, and the spot on the ground. */
  aimAt(w: World, district: number | null, spot: Point): void {
    if (!this.order) return;
    this.spot = this.order.kind === 'direct' ? spot : null;
    this.aim = this.order.kind === 'direct' ? null : district;
    this.show(w);
  }

  /** The action that gives the armed order where it is aimed, if it is aimed anywhere. */
  action(): Action | null {
    const o = this.order;
    if (!o) return null;
    if (o.kind === 'direct') return this.spot ? { kind: 'move', squads: o.squads, to: this.spot } : null;
    const district = this.aim;
    if (district === null) return null;
    if (o.kind === 'patrol') return { kind: 'hunt', squads: o.squads, district };
    return o.kind === 'team' ? { kind: 'team', district, team: o.team } : { kind: o.kind, district };
  }

  private show(w: World | null): void {
    const o = this.order;
    this.canvas.style.cursor = o ? 'crosshair' : '';
    this.banner.hidden = !o;
    if (!o) {
      this.shown = '';
      return;
    }
    const html = `${this.describe(o, w)} <span class="muted">· Esc or right-click to cancel</span>`;
    if (html === this.shown) return;
    this.shown = html;
    this.banner.innerHTML = html;
  }

  private describe(o: Order, w: World | null): string {
    if (o.kind === 'direct') return `Click where to send the ${o.squads.length === 1 ? 'squad' : 'squads'}: ${o.squads.length === 1 ? 'it patrols' : 'they patrol'} the district from there`;
    const d = w && this.aim !== null ? w.city.districts[this.aim] : null;
    const what =
      o.kind === 'team'
        ? `station a squad ${MEASURES.teams[o.team].name.toLowerCase()}`
        : o.kind === 'patrol'
          ? `send the ${o.squads.length === 1 ? 'squad' : 'squads'} to patrol it`
          : o.kind === 'strike'
          ? 'call a strike on its biggest horde'
          : o.kind === 'evacuate'
            ? 'evacuate it'
            : 'barricade its whole edge';
    if (!w || !d) return `Click a district to ${esc(what)}`;
    if (o.kind === 'team' && squadsReady(w) === 0) return `Every squad is out: click to queue a squad for <b>${esc(d.name)}</b>, sent when one is free`;
    if (o.kind !== 'fortify') return `Click to ${esc(what)}: <b>${esc(d.name)}</b>`;
    const { cells, cost } = barricadeCost(w, d);
    if (cells === 0 || isCutOff(w, d)) return `<b>${esc(d.name)}</b> is already barricaded`;
    const t = fortifyTrust(w, d);
    const trapped = t.trapped > 0 ? ` · <b class="warn">${t.trapped.toLocaleString()} trapped inside</b> · authority −${percent(t.here)} here, −${percent(t.elsewhere)} everywhere else` : ' · nobody inside';
    return `Fortify <b>${esc(d.name)}</b> for ${cost}${trapped}`;
  }
}
