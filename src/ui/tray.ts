import { Previews, type PreviewKind } from '../render/previews.ts';
import { BARRICADE, COST, CREW, GUN_NEST, SIREN_PREVIEW_M, STRUCTURES, VEHICLES, WATCHTOWER, type VehicleKind } from '../sim/config.ts';
import type { Sim } from '../sim/sim.ts';
import { STRUCTURE_TEXT } from '../sim/structures.ts';
import type { Cost } from '../sim/types.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import type { Controls, Tool } from './controls.ts';
import { costHtml, esc } from './dom.ts';
import { affordable } from './drafts.ts';

export type TrayKind = 'build' | 'units';

interface Item {
  id: PreviewKind;
  name: string;
  key?: string;
  blurb: string;
  tip: string;
  cost: (sim: Sim) => Cost;
  /** A tool to switch to, or a unit to commission on the spot. */
  action: { tool: Tool } | { unit: 'crew' | VehicleKind };
}

const PREVIEW_W = 120;
const PREVIEW_H = 84;
const REFRESH_MS = 300;

const BUILD: Item[] = [
  {
    id: 'barricade',
    name: 'Barricade',
    key: '2',
    blurb: 'Drag across a street',
    tip: `Blocks people; zombies bash through (${BARRICADE.hp} HP a cell) only when going round is too far. ${COST.barricade.materials} materials per 3 m.`,
    cost: () => COST.barricade,
    action: { tool: 'barricade' },
  },
  {
    id: 'checkpoint',
    name: 'Checkpoint',
    key: '3',
    blurb: 'Screens evacuees',
    tip: 'Within 24 m of the cordon. Evacuees leave through it and carriers among them are caught.',
    cost: () => COST.checkpoint,
    action: { tool: 'checkpoint' },
  },
  {
    id: 'watchtower',
    name: STRUCTURE_TEXT.watchtower.name,
    key: '6',
    blurb: `Sees ${WATCHTOWER.vision} m, day and night`,
    tip: STRUCTURE_TEXT.watchtower.effect,
    cost: () => STRUCTURES.watchtower.cost,
    action: { tool: 'watchtower' },
  },
  {
    id: 'gunNest',
    name: STRUCTURE_TEXT.gunNest.name,
    key: '7',
    blurb: `Shoots within ${GUN_NEST.range} m`,
    tip: `${STRUCTURE_TEXT.gunNest.effect}. Its gunfire draws zombies a little.`,
    cost: () => STRUCTURES.gunNest.cost,
    action: { tool: 'gunNest' },
  },
  {
    id: 'siren',
    name: STRUCTURE_TEXT.siren.name,
    key: '8',
    blurb: `Lures zombies ~${SIREN_PREVIEW_M} m`,
    tip: `${STRUCTURE_TEXT.siren.effect}. Lure hordes away from people, or into a gun nest.`,
    cost: () => STRUCTURES.siren.cost,
    action: { tool: 'siren' },
  },
  {
    id: 'depot',
    name: STRUCTURE_TEXT.depot.name,
    key: '9',
    blurb: 'A forward base',
    tip: STRUCTURE_TEXT.depot.effect,
    cost: () => STRUCTURES.depot.cost,
    action: { tool: 'depot' },
  },
];

const UNITS: Item[] = [
  {
    id: 'squad',
    name: 'Squad',
    key: '4',
    blurb: 'Four soldiers, hunt nearby',
    tip: 'Click where to post it: it sets out from the nearest base (or rides an empty van parked there). Hunts within 120 m of its post, runs supplies and spots finds.',
    cost: (sim) => sim.squadCost,
    action: { tool: 'squad' },
  },
  {
    id: 'crew',
    name: 'Work crew',
    blurb: 'Builds your orders',
    tip: 'Engineers who walk out and build whatever you order, nearest first. More crews build in parallel.',
    cost: () => CREW.cost,
    action: { unit: 'crew' },
  },
  {
    id: 'car',
    name: VEHICLE_TEXT.car.name,
    blurb: 'Patrols, scouts, shoots',
    tip: VEHICLE_TEXT.car.effect,
    cost: () => VEHICLES.car.cost,
    action: { unit: 'car' },
  },
  {
    id: 'van',
    name: VEHICLE_TEXT.van.name,
    blurb: 'Drives a squad out',
    tip: VEHICLE_TEXT.van.effect,
    cost: (sim) => sim.vehicleCost('van'),
    action: { unit: 'van' },
  },
  {
    id: 'bus',
    name: VEHICLE_TEXT.bus.name,
    blurb: `Evacuates ${VEHICLES.bus.capacity} at a time`,
    tip: VEHICLE_TEXT.bus.effect,
    cost: () => VEHICLES.bus.cost,
    action: { unit: 'bus' },
  },
];

/**
 * The card tray above the dock for building and recruiting: each card has a spinning model,
 * what it does, its cost (red when you can't afford it) and its key.
 */
export class Tray {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly controls: Controls;
  private previews: Previews | null = null;
  private open: TrayKind | null = null;
  private canvases: { kind: PreviewKind; canvas: HTMLCanvasElement }[] = [];
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim, controls: Controls) {
    this.root = root;
    this.sim = sim;
    this.controls = controls;
    root.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
      if (!card) return;
      const item = [...BUILD, ...UNITS].find((i) => i.id === card.dataset.item);
      if (!item) return;
      if ('tool' in item.action) controls.setTool(item.action.tool);
      else controls.commission(item.action.unit);
      this.toggle(null);
    });
  }

  get current(): TrayKind | null {
    return this.open;
  }

  toggle(kind: TrayKind | null): void {
    this.open = kind === this.open ? null : kind;
    for (const b of document.querySelectorAll<HTMLElement>('[data-tray]')) b.classList.toggle('open', b.dataset.tray === this.open);
    this.root.hidden = this.open === null;
    if (!this.open) return;
    // Each time recruiting starts, units default to leaving from the command post.
    if (this.open === 'units') this.controls.spawnFrom = 'hq';
    const items = this.open === 'build' ? BUILD : UNITS;
    this.root.innerHTML = `<header><h3>${this.open === 'build' ? 'Build' : 'Units'}</h3></header>
      <div class="cards">${items
        .map(
          (i) => `<button class="tray-card" data-item="${i.id}" data-tip="${esc(i.tip)}">
          <canvas width="${PREVIEW_W * 2}" height="${PREVIEW_H * 2}"></canvas>
          ${i.key ? `<span class="key">${i.key}</span>` : ''}
          <b>${esc(i.name)}</b><span class="blurb">${esc(i.blurb)}</span><span class="price"></span>
        </button>`,
        )
        .join('')}</div>`;
    this.canvases = items.map((i, k) => ({ kind: i.id, canvas: this.root.querySelectorAll('canvas')[k] }));
    this.refreshedAt = 0;
  }

  update(): void {
    if (!this.open) return;
    this.previews ??= new Previews(PREVIEW_W, PREVIEW_H);
    const seconds = performance.now() / 1000;
    for (const { kind, canvas } of this.canvases) this.previews.draw(kind, canvas, seconds);
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const items = this.open === 'build' ? BUILD : UNITS;
    const cards = this.root.querySelectorAll<HTMLElement>('.tray-card');
    items.forEach((item, k) => {
      const cost = item.cost(this.sim);
      const card = cards[k];
      card.classList.toggle('short', !affordable(cost, this.sim.world.stock));
      card.classList.toggle('active', 'tool' in item.action && this.controls.tool === item.action.tool);
      const price = card.querySelector('.price') as HTMLElement;
      const html = costHtml(cost);
      if (price.innerHTML !== html) price.innerHTML = html;
    });
  }
}
