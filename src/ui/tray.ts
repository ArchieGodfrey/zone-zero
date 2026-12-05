import { Previews, type PreviewKind } from '../render/previews.ts';
import { ABILITY, BARRICADE, COST, GUN_NEST, SQUAD_ROLES, VEHICLES, WATCHTOWER, type VehicleKind } from '../sim/config.ts';
import { UNLOCKS, type UnlockId } from '../sim/unlocks.ts';
import { howToUnlock } from './unlocktext.ts';
import type { Sim } from '../sim/sim.ts';
import { STRUCTURE_TEXT, structureCost } from '../sim/structures.ts';
import type { Cost } from '../sim/types.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import type { Controls, Tool } from './controls.ts';
import { costHtml, esc } from './dom.ts';

/** Which tab of the Build menu to open; the menu itself is one panel. */
export type TrayKind = 'defences' | 'support' | 'units';

interface Item {
  id: string;
  /** A spinning model; command cards show a glyph instead. */
  preview?: PreviewKind;
  glyph?: string;
  name: string;
  key?: string;
  blurb: string;
  tip: string;
  cost: (sim: Sim) => Cost;
  /** Locked until earned; the card says how. */
  unlock?: UnlockId;
  /** A tool to switch to, a unit to commission on the spot, an instant order, or a pointer to where it lives. */
  action: { tool: Tool } | { unit: VehicleKind };
}

const PREVIEW_W = 120;
const PREVIEW_H = 84;
const REFRESH_MS = 300;

const BUILD_ITEMS: Item[] = [
  {
    id: 'barricade',
    preview: 'barricade',
    name: 'Barricade',
    key: '2',
    blurb: 'Drag across a street',
    tip: `Blocks people; zombies bash through (${BARRICADE.hp} HP a cell) only when going round is too far. ${COST.barricade.supplies} supplies per 3 m.`,
    cost: () => COST.barricade,
    action: { tool: 'barricade' },
  },
  {
    id: 'watchtower',
    preview: 'watchtower',
    name: STRUCTURE_TEXT.watchtower.name,
    key: '6',
    blurb: `Sees ${WATCHTOWER.vision} m, day and night`,
    tip: STRUCTURE_TEXT.watchtower.effect,
    cost: (sim) => structureCost(sim.world, 'watchtower'),
    action: { tool: 'watchtower' },
  },
  {
    id: 'gunNest',
    preview: 'gunNest',
    name: STRUCTURE_TEXT.gunNest.name,
    key: '7',
    blurb: `Shoots within ${GUN_NEST.range} m`,
    tip: `${STRUCTURE_TEXT.gunNest.effect}. Its gunfire draws zombies a little.`,
    cost: (sim) => structureCost(sim.world, 'gunNest'),
    action: { tool: 'gunNest' },
  },
  {
    id: 'requisition',
    preview: 'requisition',
    name: STRUCTURE_TEXT.requisition.name,
    blurb: 'Earns supplies by day',
    tip: `${STRUCTURE_TEXT.requisition.effect}. No defence of its own: earn more, or defend more tonight.`,
    cost: (sim) => structureCost(sim.world, 'requisition'),
    action: { tool: 'requisition' },
  },
  {
    id: 'depot',
    preview: 'depot',
    name: STRUCTURE_TEXT.depot.name,
    key: '9',
    blurb: 'A forward base',
    tip: STRUCTURE_TEXT.depot.effect,
    cost: (sim) => structureCost(sim.world, 'depot'),
    action: { tool: 'depot' },
  },
  {
    id: 'wall',
    preview: 'barricade',
    name: 'Fortified wall',
    blurb: 'A barricade twice as strong',
    tip: `Drag across a street. Holds twice as long as a barricade. ${COST.barricade.supplies * 2} supplies per 3 m.`,
    cost: () => ({ supplies: COST.barricade.supplies * 2 }),
    unlock: 'fortifiedWall',
    action: { tool: 'wall' },
  },
  ...(['testingTent', 'fieldHospital', 'foodPoint', 'generator', 'noiseTrap'] as const).map(
    (k): Item => ({
      id: k,
      preview: k,
      name: STRUCTURE_TEXT[k].name,
      blurb: UNLOCKS[k].effect.split(':')[0],
      tip: STRUCTURE_TEXT[k].effect,
      cost: (sim) => structureCost(sim.world, k),
      unlock: k,
      action: { tool: k },
    }),
  ),
];

const UNITS: Item[] = [
  {
    id: 'squad',
    preview: 'squad',
    name: 'Squad',
    key: '4',
    blurb: 'Four soldiers, hunt nearby',
    tip: 'Click where to post it: it sets out from the nearest base (or rides an empty van parked there). Hunts within 120 m of its post, runs supplies and spots finds.',
    cost: (sim) => sim.squadCost,
    action: { tool: 'squad' },
  },
  {
    id: 'car',
    preview: 'car',
    name: VEHICLE_TEXT.car.name,
    blurb: 'Patrols, scouts, shoots',
    tip: VEHICLE_TEXT.car.effect,
    cost: () => VEHICLES.car.cost,
    action: { tool: 'car' },
  },
  {
    id: 'van',
    preview: 'van',
    name: VEHICLE_TEXT.van.name,
    blurb: 'Drives a squad out',
    tip: VEHICLE_TEXT.van.effect,
    cost: (sim) => sim.vehicleCost('van'),
    action: { tool: 'van' },
  },
  {
    id: 'lorry',
    preview: 'lorry',
    name: VEHICLE_TEXT.lorry.name,
    blurb: `Moves supplies, ${VEHICLES.lorry.capacity} a trip`,
    tip: VEHICLE_TEXT.lorry.effect,
    cost: () => VEHICLES.lorry.cost,
    action: { unit: 'lorry' },
  },
  ...(['militia', 'sniper', 'k9'] as const).map(
    (role): Item => ({
      id: role,
      preview: 'squad',
      name: UNLOCKS[role].name,
      blurb: { militia: 'Cheap, half-trained', sniper: `Shoots to ${SQUAD_ROLES.sniper.range} m`, k9: 'Sniffs out carriers' }[role],
      tip: `${UNLOCKS[role].effect}. Click where to post them.`,
      cost: (sim) => sim.roleCost(role),
      unlock: role,
      action: { tool: role },
    }),
  ),
  ...(['apc'] as const).map(
    (k): Item => ({
      id: k,
      preview: k,
      name: VEHICLE_TEXT[k].name,
      blurb: 'Armoured, carries a squad',
      tip: VEHICLE_TEXT[k].effect,
      cost: (sim) => sim.vehicleCost(k),
      unlock: k,
      action: { tool: k },
    }),
  ),
];

const DEFENCE_IDS = new Set(['barricade', 'wall', 'watchtower', 'gunNest', 'generator', 'noiseTrap']);

const ITEMS: Record<TrayKind, Item[]> = {
  defences: BUILD_ITEMS.filter((i) => DEFENCE_IDS.has(i.id)),
  support: [
    ...BUILD_ITEMS.filter((i) => !DEFENCE_IDS.has(i.id)),
    {
      id: 'vaccinate',
      glyph: '✚',
      name: UNLOCKS.vaccinate.name,
      blurb: 'Immunise an area',
      tip: `${UNLOCKS.vaccinate.effect}. Click the map.`,
      cost: () => ABILITY.vaccinate.cost,
      unlock: 'vaccinate',
      action: { tool: 'vaccinate' },
    },
  ],
  units: UNITS,
};
const TABS: { kind: TrayKind; label: string }[] = [
  { kind: 'defences', label: 'Defences' },
  { kind: 'support', label: 'Support' },
  { kind: 'units', label: 'Units' },
];

/**
 * The Build menu on the right: defences, support buildings and units, as tabs of cards with a
 * spinning model, what each does and its cost (red when you can't afford it). Placing is instant.
 */
export class Tray {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly controls: Controls;
  private previews: Previews | null = null;
  private open: TrayKind | null = null;
  private canvases: { kind: PreviewKind; canvas: HTMLCanvasElement }[] = [];
  private refreshedAt = 0;
  private items: Item[] = [];
  /** Earned cards stay marked NEW until first used. */
  private readonly used = new Set<string>();
  /** Shows the Capabilities panel, for the "more to come" card. */
  onMore: () => void = () => {};

  constructor(root: HTMLElement, sim: Sim, controls: Controls) {
    this.root = root;
    this.sim = sim;
    this.controls = controls;
    root.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-tray-close]')) {
        this.show(null);
        return;
      }
      if ((e.target as HTMLElement).closest('[data-more]')) {
        this.toggle(null);
        this.onMore();
        return;
      }
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tray-tab]');
      if (tab) {
        this.show(tab.dataset.trayTab as TrayKind);
        return;
      }
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
      if (!card) return;
      const item = [...ITEMS.defences, ...ITEMS.support, ...ITEMS.units].find((i) => i.id === card.dataset.item);
      if (!item) return;
      const w = sim.world;
      if (item.unlock && !sim.unlocked(item.unlock)) {
        w.say('info', 'info', `${UNLOCKS[item.unlock].name} is locked. ${howToUnlock(w, item.unlock)}`);
        return;
      }
      this.used.add(item.id);
      const a = item.action;
      if ('tool' in a) controls.setTool(a.tool);
      else controls.commission(a.unit);
      this.toggle(null);
    });
  }

  /** Only what can be used: anything still to earn lives in the capabilities tree. */
  private inReach(i: Item): boolean {
    return !i.unlock || this.sim.unlocked(i.unlock);
  }

  get current(): TrayKind | null {
    return this.open;
  }

  /** Opens the menu on a tab, or closes it if it is already showing that tab. */
  toggle(kind: TrayKind | null): void {
    this.show(kind === this.open ? null : kind);
  }

  show(kind: TrayKind | null): void {
    this.open = kind;
    for (const b of document.querySelectorAll<HTMLElement>('[data-tray]')) b.classList.toggle('open', this.open !== null);
    document.body.classList.toggle('build-open', this.open !== null);
    this.root.hidden = this.open === null;
    if (!this.open) return;
    // Each time recruiting starts, units default to leaving from the command post.
    if (this.open === 'units') this.controls.spawnFrom = 'hq';
    // Anything not yet earned stays out of the tray.
    const later = ITEMS[this.open].filter((i) => !this.inReach(i));
    const items = (this.items = ITEMS[this.open].filter((i) => this.inReach(i)));
    const more = later.length
      ? `<button class="tray-card more" data-more data-tip="See what is still to earn, and how (K)"><span class="card-glyph">+${later.length}</span>
          <b>To earn</b><span class="blurb">${later.length} more in the capabilities tree</span></button>`
      : '';
    const tabs = TABS.map((t) => `<button data-tray-tab="${t.kind}" class="${t.kind === this.open ? 'active' : ''}">${t.label}</button>`).join('');
    this.root.innerHTML = `<header><h3>Build</h3><button class="close" data-tray-close aria-label="Close">×</button></header><nav class="tray-tabs">${tabs}</nav>
      <div class="cards">${items
        .map(
          (i) => `<button class="tray-card" data-item="${i.id}">
          ${i.preview ? `<canvas data-preview="${i.preview}" width="${PREVIEW_W * 2}" height="${PREVIEW_H * 2}"></canvas>` : `<span class="card-glyph">${i.glyph ?? ''}</span>`}
          ${i.key ? `<span class="key">${i.key}</span>` : ''}
          <b>${esc(i.name)}</b><span class="blurb">${esc(i.blurb)}</span><span class="price"></span>
          ${i.unlock && !this.used.has(i.id) ? '<span class="new">NEW</span>' : ''}<i class="cooldown" hidden></i>
        </button>`,
        )
        .join('')}${more}</div>`;
    this.canvases = [...this.root.querySelectorAll<HTMLCanvasElement>('canvas[data-preview]')].map((canvas) => ({ kind: canvas.dataset.preview as PreviewKind, canvas }));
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
    const items = this.items;
    const cards = this.root.querySelectorAll<HTMLElement>('.tray-card:not(.more)');
    const w = this.sim.world;
    items.forEach((item, k) => {
      const cost = item.cost(this.sim);
      const card = cards[k];
      if (card.dataset.tip !== item.tip) card.dataset.tip = item.tip;
      card.classList.toggle('short', !w.canAfford(cost));
      card.classList.toggle('active', 'tool' in item.action && this.controls.tool === item.action.tool);
      const ready = w.cooldowns.get(item.id) ?? 0;
      const cooling = (card.querySelector('.cooldown') as HTMLElement);
      cooling.hidden = ready <= w.t;
      if (ready > w.t) cooling.textContent = `${Math.ceil(ready - w.t)} s`;
      const price = card.querySelector('.price') as HTMLElement;
      const html = costHtml(cost);
      if (price.innerHTML !== html) price.innerHTML = html;
    });
  }
}
