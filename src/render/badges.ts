import { LANDMARK_TEXT } from '../sim/landmarks.ts';
import type { Landmark } from '../sim/world.ts';
import { sectorClear } from '../sim/plans.ts';
import { SETPIECES } from '../sim/config.ts';
import type { PoiKind } from '../map/types.ts';
import { PRODUCTION, SHELTER } from '../sim/config.ts';
import { headcount, maxHp } from '../sim/shelters.ts';
import type { Hotspot } from '../sim/hotspots.ts';
import { EQUIPMENT_TEXT } from '../sim/exploration.ts';
import { directiveAtCell } from '../sim/directives.ts';
import { RESOURCES, type Directive } from '../sim/types.ts';
import type { Find, Shelter, World } from '../sim/world.ts';
import { ALERT_STYLE, incidentIcon, STYLE_VAR, type IncidentStyle } from '../ui/incidents.ts';
import { esc } from '../ui/dom.ts';
import { POI_COLOR, RESOURCE_COLOR, toCss } from './palette.ts';

/** Landmarks keep their mark on the map once found, so the way back to them is obvious. */
const LANDMARK_GLYPH: Record<Landmark, string> = { radio: '📡', armoury: '⚔', depot: '⛽' };

const LABEL_MIN_ZOOM = 0.9;
const ATTACK_FLASH_S = 1.5;
const TEXT_REFRESH_MS = 250;
const OFFSCREEN_MARGIN_PX = 60;
/** Height above ground of find markers, shared with picking. */
export const FIND_MARKER_Z = 10;
const SHELTER_BADGE_LIFT_M = 4;
/** Incidents this urgent beat on the map and pulse the screen edge. */
export const CRITICAL = 3;
const EDGE_MIN_URGENCY = 2;
const EDGE_MARGIN_PX = 30;
const BASE_PIN_LIFT_M = 6;
const BASE_PIN_W_PX = 170;
const BASE_PIN_H_PX = 44;
const ORDER_TEXT: Record<Directive, string> = { stay: 'Staying home', shelter: 'To the nearest shelter', evacuate: 'Evacuating', normal: 'Life as usual' };
const ORDER_ICON: Record<Directive, string> = { stay: '⌂', shelter: '⛨', evacuate: '⇱', normal: '☼' };

/** What a find holds and how to get it, for its hover tip. */
function findTip(f: Find): string {
  const what =
    f.kind === 'equipment' && f.equipment
      ? EQUIPMENT_TEXT[f.equipment].name
      : RESOURCES.filter((r) => f.cache[r])
          .map((r) => `${f.cache[r]} ${r}`)
          .join(', ') || 'Supplies';
  const survivors = f.survivors > 0 ? ` and ${f.survivors} survivors` : '';
  return `${what}${survivors}. A squad or patrol car collects it by going there.`;
}
const HQ_LIFT_M = 8;

const R = 0.8;
const pts = (list: number[]) => list.map((v) => +(v * R).toFixed(3)).join(' ');
const rect = (x: number, y: number, w: number, h: number, fill = '#fff') => `<rect x="${x * R}" y="${y * R}" width="${w * R}" height="${h * R}" fill="${fill}"/>`;

function star(): string {
  const p: number[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? 0.75 : 0.32;
    p.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return `<polygon points="${pts(p)}" fill="#fff"/>`;
}

/** White pictograms on each shelter's coloured disc, in a -1..1 box. */
const ICON: Record<PoiKind, string> = {
  hospital: rect(-0.22, -0.65, 0.44, 1.3) + rect(-0.65, -0.22, 1.3, 0.44),
  police: star(),
  fire: `<polygon points="${pts([0, -0.8, 0.5, 0, 0.4, 0.55, 0, 0.75, -0.4, 0.55, -0.5, 0])}" fill="#fff"/>`,
  school: `<polygon points="${pts([0, -0.55, 0.8, -0.15, 0, 0.25, -0.8, -0.15])}" fill="#fff"/>` + rect(-0.4, 0.05, 0.8, 0.45),
  pharmacy: `<rect x="${-0.75 * R}" y="${-0.32 * R}" width="${1.5 * R}" height="${0.64 * R}" rx="${0.32 * R}" fill="#fff"/>` + rect(-0.04, -0.32, 0.08, 0.64, '#000'),
  supermarket:
    `<polygon points="${pts([-0.75, -0.45, 0.75, -0.45, 0.5, 0.25, -0.5, 0.25])}" fill="#fff"/>` +
    `<circle cx="${-0.35 * R}" cy="${0.55 * R}" r="${0.17 * R}" fill="#fff"/><circle cx="${0.35 * R}" cy="${0.55 * R}" r="${0.17 * R}" fill="#fff"/>`,
  hardware: rect(-0.1, -0.3, 0.2, 1.05) + rect(-0.6, -0.65, 1.2, 0.38),
  fuel: rect(-0.55, -0.7, 0.8, 1.4) + rect(0.35, -0.35, 0.25, 0.9) + rect(-0.4, -0.55, 0.5, 0.35, '#000'),
  community: `<polygon points="${pts([0, -0.75, 0.7, -0.1, 0.7, 0.65, -0.7, 0.65, -0.7, -0.1])}" fill="#fff"/>`,
};

const CRATE = '<svg viewBox="-1 -1 2 2"><rect x="-.5" y="-.3" width="1" height=".75" fill="none" stroke="#2a1d08" stroke-width=".12"/><path d="M-.5 0H.5M-.18 -.3V.45M.18 -.3V.45" stroke="#2a1d08" stroke-width=".09"/></svg>';
const GEAR = (() => {
  const p: number[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rr = i % 2 === 0 ? 0.6 : 0.43;
    p.push(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  return `<svg viewBox="-1 -1 2 2"><polygon points="${p.map((v) => v.toFixed(3)).join(' ')}" fill="#0c2430"/><circle r=".2" fill="#7fd0f0"/></svg>`;
})();

interface ShelterBadge {
  root: HTMLElement;
  label: HTMLElement;
  hp: HTMLElement;
  stock: HTMLElement;
  text: string;
}

/**
 * Screen-sized markers over every shelter, home and each spotted find, as HTML laid
 * over the canvas so their text stays crisp at any zoom.
 */
export class Badges {
  readonly root = document.createElement('div');
  private readonly shelters: ShelterBadge[] = [];
  private readonly hq: HTMLElement;
  private readonly finds: { root: HTMLElement; kind: string | null }[] = [];
  private textAt = -Infinity;
  private readonly pins: HTMLElement[] = [];
  private readonly edges: HTMLElement[] = [];
  /** Clicking a pin or edge arrow: open its report. */
  onAlert: (alert: Hotspot) => void = () => {};
  onFind: (find: Find) => void = () => {};
  /** Clicking an edge arrow: go there. */
  onFocus: (x: number, y: number) => void = () => {};
  /** Clicking a base marker while recruiting: set out from there. */
  onPickBase: (ref: string) => void = () => {};
  private readonly orderTags: HTMLElement[] = [];
  private readonly basePins: HTMLElement[] = [];

  constructor(w: World) {
    this.root.id = 'badges';
    for (const s of w.shelters) this.shelters.push(this.makeShelter(s));
    this.hq = document.createElement('div');
    this.hq.className = 'badge-hq';
    this.hq.textContent = 'HQ';
    this.root.append(this.hq);
  }

  sync(
    w: World,
    toScreen: (x: number, y: number, z: number) => { x: number; y: number },
    heightOf: (s: Shelter) => number,
    hqAnchor: { x: number; y: number; z: number },
    size: { width: number; height: number },
    zoom: number,
    now: number,
    selected: Shelter | null,
  ): void {
    const refreshText = now - this.textAt > TEXT_REFRESH_MS;
    if (refreshText) this.textAt = now;
    const flash = Math.floor(now / 250) % 2 === 0;
    w.shelters.forEach((s, i) => {
      const b = this.shelters[i];
      // A building nobody has seen yet is just a dark shape in the fog.
      if (!s.discovered) {
        b.root.hidden = true;
        return;
      }
      const p = toScreen(s.x, s.y, heightOf(s) + SHELTER_BADGE_LIFT_M);
      if (!s.active || !place(b.root, p, size)) return;
      const attacked = w.t - s.lastAttackedAt < ATTACK_FLASH_S;
      b.root.classList.toggle('selected', selected === s);
      b.root.classList.toggle('attacked', attacked && flash);
      b.root.classList.toggle('compact', zoom < LABEL_MIN_ZOOM && !attacked && selected !== s);
      if (!refreshText) return;
      const watched = w.visible[w.grid.cellAt(s.x, s.y)] === 1;
      const mark = s.landmark ? `${LANDMARK_GLYPH[s.landmark]} ` : '';
      const text = mark + (s.overrun ? 'OVERRUN' : s.secured ? `${headcount(s)}/${s.capacity}` : s.landmark ? LANDMARK_TEXT[s.landmark].name : watched ? 'Unclaimed' : '?');
      if (text !== b.text) {
        b.text = text;
        b.label.textContent = text;
      }
      const showBars = watched && !s.overrun;
      const hp = Math.max(0, s.hp / maxHp(w, s));
      b.hp.hidden = !showBars;
      b.hp.style.setProperty('--fill', `${Math.round(hp * 100)}%`);
      b.hp.style.setProperty('--colour', hp > 0.5 ? '#86e04f' : hp > 0.25 ? '#ffd166' : '#ff4d4d');
      const out = PRODUCTION[s.kind]?.resource;
      b.stock.hidden = !showBars || !out || s.stock < 1;
      if (out) b.stock.style.setProperty('--fill', `${Math.round(Math.min(1, s.stock / SHELTER.stockCap) * 100)}%`);
    });

    place(this.hq, toScreen(hqAnchor.x, hqAnchor.y, hqAnchor.z + HQ_LIFT_M), size);

    const pending = w.finds.filter((f) => f.discovered && !f.collected);
    while (this.finds.length < pending.length) {
      const root = document.createElement('div');
      root.className = 'badge-find';
      this.root.append(root);
      this.finds.push({ root, kind: null });
    }
    this.finds.forEach((b, i) => {
      const f = pending[i];
      if (!f) {
        b.root.hidden = true;
        return;
      }
      place(b.root, toScreen(f.x, f.y, FIND_MARKER_Z), size);
      if (b.kind !== f.kind) {
        b.kind = f.kind;
        const equipment = f.kind === 'equipment';
        b.root.classList.toggle('equipment', equipment);
        b.root.innerHTML = `<div class="disc">${equipment ? GEAR : CRATE}</div><span>${equipment ? 'Equipment' : 'Supplies'}</span>`;
        b.root.dataset.tip = findTip(f);
        b.root.onclick = () => this.onFind(f);
      }
    });
  }

  /**
   * A pin over each incident in its kind's icon and colour (beating when critical), and an arrow
   * at the screen edge towards urgent incidents and spotted finds that are off-screen.
   */
  syncIncidents(
    alerts: readonly Hotspot[],
    finds: readonly Find[],
    toScreen: (x: number, y: number, z: number) => { x: number; y: number },
    size: { width: number; height: number },
    edgeArrows: boolean,
  ): void {
    alerts.forEach((a, i) => {
      const pin = (this.pins[i] ??= this.makePin('alert-pin'));
      const style = ALERT_STYLE[a.kind];
      this.dress(pin, style, a.urgency >= CRITICAL, a.count);
      pin.classList.toggle('unconfirmed', a.precise === false);
      pin.dataset.tip = a.label;
      pin.onclick = () => this.onAlert(a);
      place(pin, toScreen(a.x, a.y, 0), size);
    });
    for (let i = alerts.length; i < this.pins.length; i++) this.pins[i].hidden = true;

    const targets: { x: number; y: number; style: IncidentStyle; critical: boolean; tip: string; open: () => void }[] = [];
    if (edgeArrows) {
      for (const a of alerts) {
        if (a.urgency < EDGE_MIN_URGENCY) continue;
        targets.push({ x: a.x, y: a.y, style: ALERT_STYLE[a.kind], critical: a.urgency >= CRITICAL, tip: a.label, open: () => this.onFocus(a.x, a.y) });
      }
      for (const f of finds) {
        targets.push({ x: f.x, y: f.y, style: 'supply', critical: false, tip: f.kind === 'equipment' ? 'Equipment' : 'Supplies', open: () => this.onFocus(f.x, f.y) });
      }
    }
    const cx = size.width / 2;
    const cy = size.height / 2;
    let n = 0;
    for (const t of targets) {
      const s = toScreen(t.x, t.y, 0);
      const m = EDGE_MARGIN_PX;
      if (s.x >= m && s.x <= size.width - m && s.y >= m && s.y <= size.height - m) continue;
      const angle = Math.atan2(s.y - cy, s.x - cx);
      const reach = Math.min(Math.abs((cx - m) / Math.cos(angle) || Infinity), Math.abs((cy - m) / Math.sin(angle) || Infinity));
      const edge = (this.edges[n] ??= this.makePin('edge-pin'));
      this.dress(edge, t.style, t.critical);
      edge.style.setProperty('--angle', `${angle}rad`);
      edge.dataset.tip = t.tip;
      edge.onclick = t.open;
      place(edge, { x: cx + Math.cos(angle) * reach, y: cy + Math.sin(angle) * reach }, size);
      n++;
    }
    for (let i = n; i < this.edges.length; i++) this.edges[i].hidden = true;
  }

  /** A label on each area order still in force: what everyone there has been told to do. */
  syncOrders(w: World, toScreen: (x: number, y: number, z: number) => { x: number; y: number }, size: { width: number; height: number }): void {
    let n = 0;
    for (const o of w.areaOrders) {
      const cell = w.grid.cellAt(o.x, o.y);
      if (cell < 0 || w.directiveGrid[cell] === 0 || directiveAtCell(w, cell) !== o.directive) continue;
      const tag = (this.orderTags[n++] ??= this.makePin('order-tag'));
      const target = o.target >= 0 ? w.shelters[o.target] : null;
      const text = target ? `To ${target.name}` : ORDER_TEXT[o.directive];
      const key = `${o.directive}:${text}`;
      if (tag.dataset.key !== key) {
        tag.dataset.key = key;
        tag.className = `order-tag d-${o.directive}`;
        tag.innerHTML = `<i>${ORDER_ICON[o.directive]}</i>${esc(text)}`;
      }
      place(tag, toScreen(o.x, o.y, 0), size);
    }
    for (const sector of w.sectors) {
      const tag = (this.orderTags[n++] ??= this.makePin('order-tag'));
      const c = sectorClear(w, sector);
      const text = `${sector.name} · ${sector.stance === 'hunt' ? 'hunting' : 'holding'} · ${c.clear ? 'clear' : `${c.seen + c.outbreaks} to clear`}`;
      const key = `sector:${text}`;
      if (tag.dataset.key !== key) {
        tag.dataset.key = key;
        tag.className = `order-tag sector${c.clear ? ' clear' : ''}`;
        tag.innerHTML = `<i>▦</i>${esc(text)}`;
      }
      place(tag, toScreen(sector.x, sector.y, 0), size);
    }
    for (const f of w.forecasts) {
      if (!f.announced || f.done) continue;
      const tag = (this.orderTags[n++] ??= this.makePin('order-tag'));
      const text = `${f.kind === 'horde' ? `Horde of ~${f.size}` : `${f.size} survivors`} · ${SETPIECES[f.kind].arriveHour}:00`;
      const key = `forecast:${text}`;
      if (tag.dataset.key !== key) {
        tag.dataset.key = key;
        tag.className = `order-tag forecast ${f.kind}`;
        tag.innerHTML = `<i>${f.kind === 'horde' ? '⚠' : '⇲'}</i>${esc(text)}`;
      }
      place(tag, toScreen(f.x, f.y, 0), size);
    }
    for (let i = n; i < this.orderTags.length; i++) this.orderTags[i].hidden = true;
  }

  /** While recruiting: a marker on every base, the chosen one highlighted; click one to set out from it. */
  syncBases(
    list: readonly { ref: string; name: string; x: number; y: number }[] | null,
    chosen: string,
    toScreen: (x: number, y: number, z: number) => { x: number; y: number },
    size: { width: number; height: number },
  ): void {
    const bases = list ?? [];
    const taken: { x: number; y: number }[] = [];
    bases.forEach((b, i) => {
      const pin = (this.basePins[i] ??= this.makePin('base-pin'));
      const picked = b.ref === chosen;
      const key = `${b.ref}:${picked}`;
      if (pin.dataset.key !== key) {
        pin.dataset.key = key;
        pin.classList.toggle('chosen', picked);
        pin.innerHTML = `<span class="flag">${picked ? 'Setting out from' : 'Set out from'}</span><b>${esc(b.ref === 'hq' ? 'Home' : b.name)}</b>`;
        delete pin.dataset.tip;
      }
      pin.onclick = () => this.onPickBase(b.ref);
      // Bases next door to each other stack their markers rather than overlap.
      const at = toScreen(b.x, b.y, BASE_PIN_LIFT_M);
      while (taken.some((t) => Math.abs(t.x - at.x) < BASE_PIN_W_PX && Math.abs(t.y - at.y) < BASE_PIN_H_PX)) at.y -= BASE_PIN_H_PX;
      taken.push(at);
      place(pin, at, size);
    });
    for (let i = bases.length; i < this.basePins.length; i++) this.basePins[i].hidden = true;
  }

  private makePin(className: string): HTMLElement {
    const el = document.createElement('div');
    el.className = className;
    this.root.append(el);
    return el;
  }

  /** Sets a pin's icon and colour, rebuilding its markup only when they change. */
  private dress(el: HTMLElement, style: IncidentStyle, critical: boolean, count?: number): void {
    const key = `${style}:${count ?? ''}`;
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      el.style.setProperty('--c', `var(${STYLE_VAR[style]})`);
      el.innerHTML = el.classList.contains('alert-pin')
        ? `<div class="diamond">${incidentIcon(style)}</div><div class="stem"></div>${count && count > 1 ? `<span class="count">${count}</span>` : ''}`
        : incidentIcon(style);
    }
    el.classList.toggle('critical', critical);
  }

  private makeShelter(s: Shelter): ShelterBadge {
    const root = document.createElement('div');
    root.className = 'badge';
    root.innerHTML = `<div class="disc" style="background:${toCss(POI_COLOR[s.kind])}"><svg viewBox="-1 -1 2 2">${ICON[s.kind]}</svg></div>
      <span class="label">${esc(String(s.capacity))}</span><i class="bar hp"></i><i class="bar stock"></i>`;
    const out = PRODUCTION[s.kind]?.resource;
    const stock = root.querySelector<HTMLElement>('.stock') as HTMLElement;
    if (out) stock.style.setProperty('--colour', toCss(RESOURCE_COLOR[out]));
    this.root.append(root);
    return {
      root,
      label: root.querySelector('.label') as HTMLElement,
      hp: root.querySelector('.hp') as HTMLElement,
      stock,
      text: '',
    };
  }
}

/** Moves a marker to a screen point; hides it (and returns false) when it is well off-screen. */
function place(el: HTMLElement, p: { x: number; y: number }, size: { width: number; height: number }): boolean {
  const off = p.x < -OFFSCREEN_MARGIN_PX || p.y < -OFFSCREEN_MARGIN_PX || p.x > size.width + OFFSCREEN_MARGIN_PX || p.y > size.height + OFFSCREEN_MARGIN_PX;
  el.hidden = off;
  if (!off) el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
  return !off;
}
