import { structureCost } from '../sim/structures.ts';
import { pointInPolygon } from '../map/geom.ts';
import type { Pt } from '../map/types.ts';
import type { DebugOverlay, MapLayer, Renderer, Selection } from '../render/renderer.ts';
import { isHqShelter, nodes } from '../sim/supplies.ts';
import { PATROL_RADIUS } from '../sim/sim.ts';
import type { Resource } from '../sim/types.ts';
import type { RequestId } from '../sim/army.ts';
import {
  ARMY,
  COST,
  CREW,
  SUPPORT,
  DEMOLISH_RADIUS,
  GUN_NEST,
  SIREN_PREVIEW_M,
  SQUAD,
  WATCHTOWER,
  type StructureKind,
  type VehicleKind,
} from '../sim/config.ts';
import type { Cost } from '../sim/types.ts';
import type { Draft, PointTool, RoleTool } from './drafts.ts';
import { ABILITY as ABILITY_SPEC } from '../sim/config.ts';
import type { AbilityId } from '../sim/abilities.ts';
import { zombieClusters, type Hotspot } from '../sim/hotspots.ts';
import type { Sim } from '../sim/sim.ts';
import type { Find, Squad, Structure, Vehicle } from '../sim/world.ts';
import type { AgentSubject } from './agentcard.ts';
import { baseFor, baseList } from '../sim/logistics.ts';
import { settings } from './settings.ts';
import { ALERT_STYLE, type IncidentStyle } from './incidents.ts';
import { squadMaxHp } from '../sim/squads.ts';
import { headcount } from '../sim/shelters.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import { recordUndo } from './undo.ts';
import type { TrayKind } from './tray.ts';

/** Tools from the Command tray: a click (or a drawn line or route) on the map. */
export type CommandTool = 'fireworks' | 'firebreak' | 'closeBridge' | 'vaccinate' | 'fallback' | 'corridor' | 'patrol';
export type Tool = 'select' | 'area' | 'barricade' | 'wall' | 'checkpoint' | 'squad' | 'demolish' | StructureKind | VehicleKind | RoleTool | CommandTool;
export type PendingOrder = 'defend' | 'supply' | 'send-to' | 'army' | 'drive' | 'route';
/** What a click on the map does for the selected units. */
export type UnitMode = 'move' | 'escort' | 'patrol' | 'gather' | 'scout';
export type CycleKind = 'alerts' | 'zombies' | 'squads' | 'shelters' | 'finds';
export type InfoSubject = { kind: 'alert'; alert: Hotspot } | { kind: 'find'; find: Find };

const TOOL_KEYS: Record<string, Tool> = {
  '1': 'select',
  '2': 'barricade',
  '3': 'checkpoint',
  '4': 'squad',
  '5': 'demolish',
  '6': 'watchtower',
  '7': 'gunNest',
  '9': 'depot',
};
const STRUCTURE_TOOLS: ReadonlySet<Tool> = new Set(['watchtower', 'gunNest', 'depot', 'testingTent', 'fieldHospital', 'foodPoint', 'generator', 'noiseTrap', 'requisition']);
const BUILD_TOOLS: ReadonlySet<Tool> = new Set(['barricade', 'wall', 'checkpoint', 'demolish', ...STRUCTURE_TOOLS]);
const ROLE_TOOLS: ReadonlySet<Tool> = new Set(['militia', 'sniper', 'k9']);
const COMMAND_TOOLS: ReadonlySet<Tool> = new Set(['fireworks', 'firebreak', 'closeBridge', 'vaccinate', 'fallback', 'corridor', 'patrol']);
const TARGETED: ReadonlySet<Tool> = new Set(['fireworks', 'firebreak', 'closeBridge', 'vaccinate']);
const ROUTE_COLOR = { corridor: 0x7bd88f, patrol: 0x4ea8ff } as const;
/** A fallback line waits for zombies this far beyond its ends. */
const FALLBACK_TRIGGER_M = 50;
const TOOL_LABEL: Record<Tool, string> = {
  select: 'Select',
  area: 'Area',
  barricade: 'Barricade',
  wall: 'Fortified wall',
  militia: 'Militia',
  sniper: 'Sniper team',
  k9: 'K9 team',
  fireworks: 'Fireworks',
  firebreak: 'Firebreak',
  closeBridge: 'Close a bridge',
  vaccinate: 'Vaccinate',
  fallback: 'Fallback line',
  corridor: 'Corridor',
  patrol: 'Patrol route',
  checkpoint: 'Checkpoint',
  squad: 'Squad',
  demolish: 'Demolish',
  watchtower: 'Watchtower',
  gunNest: 'Gun nest',
  siren: 'Siren',
  depot: 'Depot',
  testingTent: 'Testing tent',
  fieldHospital: 'Field hospital',
  foodPoint: 'Food point',
  generator: 'Generator',
  noiseTrap: 'Noise trap',
  requisition: 'Requisition post',
  car: 'Patrol car',
  van: 'Squad van',
  bus: 'Bus',
  apc: 'Armoured carrier',
  heli: 'Helicopter',
  decoy: 'Decoy car',
  lorry: 'Supply lorry',
};
const VEHICLE_TOOLS: ReadonlySet<Tool> = new Set(['car', 'van', 'bus', 'apc', 'heli', 'decoy', 'lorry']);
const STRUCTURE_PREVIEW: Record<StructureKind, { radius: number; color: number }> = {
  watchtower: { radius: WATCHTOWER.vision, color: 0x8fd3ff },
  gunNest: { radius: GUN_NEST.range, color: 0xff8a3d },
  siren: { radius: SIREN_PREVIEW_M, color: 0xf2c94c },
  depot: { radius: 6, color: 0x7bd88f },
  testingTent: { radius: SUPPORT.testingTent.radius, color: 0xe8f0ff },
  fieldHospital: { radius: SUPPORT.fieldHospital.radius, color: 0xff5c7a },
  foodPoint: { radius: 6, color: 0x7fd47f },
  generator: { radius: SUPPORT.generator.vision, color: 0xffe27a },
  noiseTrap: { radius: SIREN_PREVIEW_M / 2, color: 0xffa040 },
  requisition: { radius: 6, color: 0xc9a26b },
};
const DEBUG_OVERLAYS: DebugOverlay[] = ['off', 'terrain', 'zombies', 'routes'];
const ZOOM_PER_PIXEL = 0.0015;
// Trackpad pinch arrives as ctrl+wheel with much smaller deltas than a scroll.
const PINCH_ZOOM_PER_PIXEL = 0.01;
const LINE_HEIGHT_PX = 16;
const MAX_ZOOM_PER_EVENT = 0.25;
const MOUSE_WHEEL_MIN_DELTA = 40;
const DRAG_THRESHOLD_PX = 5;
const ELLIPSE_POINTS = 40;
/** The largest area one order can cover. */
const MAX_AREA_RADIUS_M = 150;
const SQUAD_MODE: Record<Squad['mode'], string> = {
  hold: 'Holding',
  hunt: 'Hunting',
  move: 'Moving',
  return: 'Returning',
  supply: 'Supply run',
};
const MIN_ELLIPSE_PX = 12;
/** When following an order, keep this much of the screen around the route. */
const FOLLOW_MARGIN = 0.7;
/** Camera turn per pixel of horizontal right-drag. */
const ROTATE_RAD_PER_PX = 0.008;
/** Camera tilt per pixel of vertical right-drag (down tilts towards top-down). */
const TILT_RAD_PER_PX = 0.006;
const KEY_TILT_RAD = (12 * Math.PI) / 180;
const PICK_RADIUS_PX = 16;
const AGENT_PICK_PX = 12;
const FOCUS_ZOOM = 2.5;
const KEY_PAN_PX_PER_S = 900;
const KEY_PAN_EASE_MS = 220;
/** Screen direction the map moves for each pan key (the view moves the other way). */
const PAN_DIRECTION: Record<string, [number, number]> = {
  w: [0, 1],
  arrowup: [0, 1],
  s: [0, -1],
  arrowdown: [0, -1],
  a: [1, 0],
  arrowleft: [1, 0],
  d: [-1, 0],
  arrowright: [-1, 0],
};

const TRAY_LABEL: Record<TrayKind, string> = {
  build: 'Build',
  units: 'Units',
  command: 'Command',
};

function trayOf(tool: Tool): TrayKind | null {
  if (tool === 'demolish' || tool === 'select' || tool === 'area') return null;
  if (BUILD_TOOLS.has(tool)) return 'build';
  if (COMMAND_TOOLS.has(tool)) return 'command';
  return 'units';
}

/**
 * Mouse wheels zoom. Trackpads scroll in small fractional steps and pinch with ctrl held, so a
 * two-finger scroll pans like a map and a pinch zooms.
 */
function wheelIntent(e: WheelEvent): 'zoom' | 'pan' {
  if (e.ctrlKey) return 'zoom';
  const mouseLike = e.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= MOUSE_WHEEL_MIN_DELTA);
  return mouseLike ? 'zoom' : 'pan';
}

function zoomFactor(e: WheelEvent): number {
  const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * LINE_HEIGHT_PX : e.deltaY;
  const amount = pixels * (e.ctrlKey ? PINCH_ZOOM_PER_PIXEL : ZOOM_PER_PIXEL);
  return Math.exp(-Math.max(-MAX_ZOOM_PER_EVENT, Math.min(MAX_ZOOM_PER_EVENT, amount)));
}

/** A mouse pan locked to one screen axis, or free. Undecided until the drag has gone a little way. */
type Latch = 'x' | 'y' | 'free' | null;

/** A mouse drag that starts within this of horizontal or vertical sticks to that axis. */
const LATCH_RAD = (15 * Math.PI) / 180;
/** How far it must stray across the axis to break free. */
const LATCH_BREAK_PX = 40;
/** Velocity for a flick is measured over this much of the end of a drag. */
const FLING_WINDOW_MS = 80;
const DOUBLE_TAP_MS = 320;
const DOUBLE_TAP_PX = 30;
const DOUBLE_TAP_ZOOM = 2;
/** A two-finger tap this short, barely moving, zooms out. */
const TWO_FINGER_TAP_MS = 250;
const GROUP_DOUBLE_MS = 400;
const CURSOR_CHECK_MS = 60;
const PATROL_COLOUR = 0x4ea8ff;
/** Cursors that say what the next click does with units selected. */
const svgCursor = (svg: string, x: number, y: number, fallback: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${fallback}`;
const CURSOR = {
  move: svgCursor(
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M3 3l20 8-8.5 2.5L12 22z" fill="#e8de34" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    3,
    3,
    'crosshair',
  ),
  clear: svgCursor(
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M6 25V5h12l4 3v17z" fill="#7fd39a" stroke="#111" stroke-width="1.6"/><path d="M12 9h4v16h-4z" fill="#111" opacity=".55"/></svg>',
    14,
    14,
    'pointer',
  ),
  escort: svgCursor(
    '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M14 3l9 3.5v6.5c0 5.5-3.8 9.3-9 11.5-5.2-2.2-9-6-9-11.5V6.5z" fill="#4ea8ff" stroke="#111" stroke-width="1.6"/></svg>',
    14,
    14,
    'pointer',
  ),
};

/** What the current mouse drag is doing. */
type Pointer =
  /** Left button down, not yet moved far enough to count as a drag: release means click. */
  | {
      mode: 'press';
      px: number;
      py: number;
      lasso: boolean;
      shift: boolean;
      touch: boolean;
    }
  | {
      mode: 'pan';
      px: number;
      py: number;
      mouse: boolean;
      latch: Latch;
      drift: number;
      samples: { t: number; x: number; y: number }[];
    }
  /** Shift+drag: a circle on the ground growing from the press point out to the pointer. */
  | { mode: 'ellipse'; x0: number; y0: number; x1: number; y1: number }
  /** Right button: drag sideways to rotate; release without moving to command squads. */
  /** Right button: drag sideways to rotate and up or down to tilt; a click without dragging releases everything. */
  | {
      mode: 'orbit';
      startX: number;
      startY: number;
      px: number;
      py: number;
      moved: boolean;
    }
  | {
      mode: 'barricade';
      x: number;
      y: number;
      fortified: boolean;
      plan: boolean;
    }
  | { mode: 'demolish' }
  /** Placing a patrol circle: a click gives the default size, a drag sizes it. */
  | { mode: 'patrol'; x: number; y: number };

export interface Target {
  x: number;
  y: number;
  selection?: Selection;
  /** For the chip's quick-select list. */
  label: string;
  detail: string;
  icon: IncidentStyle;
  /** Opens a report instead of selecting, for alerts and finds. */
  info?: InfoSubject;
}

/**
 * Input follows common map and city-builder conventions: left-drag pans, right-drag rotates,
 * the wheel or a pinch zooms, WASD and arrows pan, Q/E rotate. Selecting is a click; the lasso is
 * the secondary action on Shift+drag. Tab steps through whatever the dock's selector says.
 */
export class Controls {
  tool: Tool = 'select';
  speed = 1;
  debug: DebugOverlay = 'off';
  selection: Selection = null;
  pending: PendingOrder | null = null;
  /** The Army request waiting for a target, when `pending` is 'army'. */
  pendingRequest: RequestId | null = null;
  lasso: { x: number; y: number }[] | null = null;
  /** The circle being drawn, on the ground. */
  lassoArea: Pt[] | null = null;
  cycleKind: CycleKind = 'alerts';
  /** Called whenever tool, selection or pending order changes, so panels can re-render. */
  onChange: () => void = () => {};
  onToggleArmy: () => void = () => {};
  onToggleCapabilities: () => void = () => {};
  /** Opens the situation report for an alert or find the player clicked. */
  onInfo: (subject: InfoSubject) => void = () => {};
  /** Esc with nothing to cancel. */
  onMenu: () => void = () => {};
  /** Opens or closes the build or units tray (null closes it). */
  onTray: (kind: TrayKind | null) => void = () => {};
  /** Stops of a corridor or patrol route being drawn. */
  route: Pt[] = [];
  /** What a click on the map does with units selected. */
  unitMode: UnitMode = 'move';
  /** The person the escort chip by the cursor would escort. */
  private escortTarget = -1;
  /** The map layer shown, if any. */
  layer: MapLayer | null = null;
  /** A supply route waiting for the player to pick its destination. */
  routeDraft: { from: string; resource: Resource } | null = null;
  /** Base ref new units set out from: the command post unless the player picks another on the map. */
  spawnFrom = 'hq';
  /** Placements drawn but not yet confirmed (with the confirm setting on). */
  drafts: Draft[] = [];
  /** What the current tool would cost where the pointer is, for the top bar. */
  hoverCost: Cost | null = null;
  /** While aiming a drive or defend order: from the unit to the pointer. */
  routePreview: {
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null = null;
  /** A person, zombie or crew was clicked (null: something else was). */
  onAgent: (subject: AgentSubject | null) => void = () => {};
  private pausedSpeed = 1;
  /** Pan keys held down, with when each was pressed. */
  private readonly panKeys = new Map<string, number>();
  private pointer: Pointer | null = null;
  private readonly cycle: Record<CycleKind, number> = {
    alerts: -1,
    zombies: -1,
    squads: -1,
    shelters: -1,
    finds: -1,
  };
  private readonly renderer: Renderer;
  private readonly sim: Sim;
  private readonly getAlerts: () => Hotspot[];

  constructor(canvas: HTMLCanvasElement, renderer: Renderer, sim: Sim, getAlerts: () => Hotspot[]) {
    this.renderer = renderer;
    this.sim = sim;
    this.getAlerts = getAlerts;

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.onDown(canvas, e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => this.onUp(e));
    canvas.addEventListener('dblclick', (e) => {
      if (this.tool === 'select' && !this.pending) this.zoomBy(e.offsetX, e.offsetY, DOUBLE_TAP_ZOOM);
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (wheelIntent(e) === 'zoom') renderer.zoomAt(e.offsetX, e.offsetY, zoomFactor(e) ** settings.zoomSpeed);
        else {
          renderer.stopMotion();
          renderer.pan(-e.deltaX, -e.deltaY);
        }
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => this.panKeys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.panKeys.clear());
    this.bindDock();
  }

  setTool(tool: Tool): void {
    if (tool !== this.tool) this.route = [];
    // Drawing a plan shows the plans already in force.
    if ((tool === 'fallback' || tool === 'corridor' || tool === 'patrol') && this.layer !== 'plans') this.toggleLayer('plans');
    this.tool = tool;
    this.pending = null;
    this.routePreview = null;
    this.hoverCost = null;
    this.renderer.clearPreview();
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) b.classList.toggle('active', b.dataset.tool === tool);
    // The tray buttons name the tool in use, so it's clear what a click on the map will do.
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tray]')) {
      const mine = trayOf(tool) === b.dataset.tray;
      b.classList.toggle('active', mine);
      const label = b.querySelector('.tray-label');
      if (label) label.textContent = mine ? TOOL_LABEL[tool] : TRAY_LABEL[b.dataset.tray as TrayKind];
    }
    this.onChange();
  }

  /** Glides the camera while pan keys are held, easing up to full speed. */
  update(dtMs: number): void {
    if (this.panKeys.size === 0) return;
    const now = performance.now();
    let dx = 0;
    let dy = 0;
    let held = 0;
    for (const [key, since] of this.panKeys) {
      const [kx, ky] = PAN_DIRECTION[key] ?? [0, 0];
      dx += kx;
      dy += ky;
      held = Math.max(held, now - since);
    }
    const len = Math.hypot(dx, dy);
    if (len === 0) return;
    this.renderer.stopMotion();
    const ease = Math.min(1, held / KEY_PAN_EASE_MS);
    const step = (KEY_PAN_PX_PER_S * (0.25 + 0.75 * ease) * Math.min(dtMs, 50)) / 1000;
    this.renderer.pan((dx / len) * step, (dy / len) * step);
  }

  setSpeed(speed: number): void {
    // Choosing a speed during the briefing begins the response.
    if (speed > 0 && this.sim.world.status === 'preparing') this.sim.begin();
    if (speed > 0) this.pausedSpeed = speed;
    this.speed = speed;
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      b.classList.toggle('active', Number(b.dataset.speed) === speed);
    }
  }

  select(selection: Selection): void {
    if (selection !== this.selection) this.unitMode = 'move';
    this.hideEscortChip();
    this.selection = selection;
    this.pending = null;
    this.onChange();
  }

  beginPending(order: PendingOrder): void {
    this.setTool('select');
    this.pending = order;
    this.onChange();
  }

  /** Shows a map layer, or hides it if it is already showing. */
  toggleLayer(layer: MapLayer | null): void {
    this.layer = layer === this.layer ? null : layer;
    for (const b of document.querySelectorAll<HTMLElement>('[data-layer]')) b.classList.toggle('active', b.dataset.layer === this.layer);
    this.onChange();
  }

  /** Starts a supply route from a building: the next click picks where it goes. */
  beginRoute(from: string, resource: Resource): void {
    this.routeDraft = { from, resource };
    if (this.layer !== 'supplies') this.toggleLayer('supplies');
    this.beginPending('route');
  }

  targetRequest(id: RequestId): void {
    this.beginPending('army');
    this.pendingRequest = id;
    this.onChange();
  }

  flyTo(x: number, y: number): void {
    this.renderer.flyTo(x, y, Math.max(this.renderer.zoom, FOCUS_ZOOM));
  }

  private bindDock(): void {
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
      button.addEventListener('click', () => this.setTool(button.dataset.tool as Tool));
    }
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) {
      button.addEventListener('click', () => this.setSpeed(Number(button.dataset.speed)));
    }
    for (const dropdown of document.querySelectorAll<HTMLElement>('.dropdown')) {
      dropdown.querySelector(':scope > button')?.addEventListener('click', () => dropdown.classList.toggle('open'));
    }
    // Clicking anywhere else closes open menus.
    window.addEventListener('pointerdown', (e) => {
      for (const d of document.querySelectorAll<HTMLElement>('.dropdown.open')) {
        if (!d.contains(e.target as Node)) d.classList.remove('open');
      }
    });
    // Picking a chip makes it what Tab cycles; picking the active chip again jumps to the next one.
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-tray]')) {
      button.addEventListener('click', () => this.onTray(button.dataset.tray as TrayKind));
    }
    document.getElementById('view-toggle')?.addEventListener('click', () => this.toggleView());
    document.getElementById('rotate-left')?.addEventListener('click', () => this.renderer.rotate(-1));
    document.getElementById('rotate-right')?.addEventListener('click', () => this.renderer.rotate(1));
    document.getElementById('fit')?.addEventListener('click', () => this.renderer.fit());
    document.getElementById('compass')?.addEventListener('click', () => this.renderer.resetNorth());
    for (const b of document.querySelectorAll<HTMLElement>('[data-layer]')) b.addEventListener('click', () => this.toggleLayer(b.dataset.layer as MapLayer));
  }

  setCycleKind(kind: CycleKind): void {
    this.cycleKind = kind;
    for (const chip of document.querySelectorAll<HTMLButtonElement>('[data-cycle]')) chip.classList.toggle('active', chip.dataset.cycle === kind);
  }

  /** How many of each kind Tab could visit right now, for the chip counts. */
  cycleCounts(): Record<CycleKind, number> {
    return {
      alerts: this.targets('alerts').length,
      zombies: this.targets('zombies').length,
      squads: this.targets('squads').length,
      shelters: this.sim.world.shelters.filter((s) => s.active && (s.occupants > 0 || this.sim.world.t - s.lastAttackedAt < 30)).length,
      finds: this.targets('finds').length,
    };
  }

  private toggleView(): void {
    this.renderer.setView(!this.renderer.isometric);
    this.syncViewLabel();
  }

  /** The 2D/3D button offers whichever view the camera isn't in. */
  private syncViewLabel(): void {
    const label = document.getElementById('view-toggle');
    const text = this.renderer.isometric ? '2D' : '3D';
    if (label && label.textContent !== text) label.textContent = text;
  }

  private cycleTo(kind: CycleKind, reverse = false): void {
    const targets = this.targets(kind);
    if (targets.length === 0) {
      this.sim.world.say('info', 'info', `Nothing to cycle through under "${kind}" right now`);
      return;
    }
    const step = reverse ? -1 : 1;
    const i = (((this.cycle[kind] + step) % targets.length) + targets.length) % targets.length;
    this.cycle[kind] = i;
    this.goTo(kind, i, targets);
  }

  /** Flies to one of a chip's targets and selects it (or opens its report). */
  goTo(kind: CycleKind, index: number, targets = this.targets(kind)): void {
    const t = targets[index];
    if (!t) return;
    this.cycle[kind] = index;
    if (t.selection !== undefined) this.select(t.selection);
    if (t.info) this.onInfo(t.info);
    this.flyTo(t.x, t.y);
    const unit = t.selection?.kind === 'group' ? (t.selection.squads[0] ?? t.selection.vehicles[0]) : undefined;
    if (unit) this.followUnit(unit);
  }

  /** Everything a Tab chip can visit, most pressing first, labelled for its quick-select list. */
  targets(kind: CycleKind): Target[] {
    const w = this.sim.world;
    const where = (x: number, y: number) => w.places.describe(x, y);
    switch (kind) {
      case 'alerts':
        return this.getAlerts().map((a) => ({
          x: a.x,
          y: a.y,
          label: a.label,
          detail: where(a.x, a.y),
          icon: ALERT_STYLE[a.kind],
          info: { kind: 'alert', alert: a },
        }));
      case 'zombies':
        return zombieClusters(w, true).map((c) => ({
          x: c.x,
          y: c.y,
          label: `${c.count} zombie${c.count > 1 ? 's' : ''}`,
          detail: where(c.x, c.y),
          icon: 'outbreak',
        }));
      case 'squads':
        return [
          ...w.squads.map((squad): Target => ({
            x: squad.x,
            y: squad.y,
            selection: {
              kind: 'group',
              squads: [squad],
              vehicles: [],
              area: null,
            },
            label: squad.elite ? 'National Guard' : 'Squad',
            detail: `${SQUAD_MODE[squad.mode]} · ${Math.floor(squad.hp)}/${squadMaxHp(squad)} HP`,
            icon: 'squad',
          })),
          ...w.vehicles.map((v): Target => ({
            x: v.x,
            y: v.y,
            selection: { kind: 'group', squads: [], vehicles: [v], area: null },
            label: VEHICLE_TEXT[v.kind].name,
            detail: `${v.stranded ? 'Out of fuel' : v.state} · ${where(v.x, v.y)}`,
            icon: 'supply',
          })),
        ];
      case 'shelters':
        return w.shelters
          .filter((s) => s.active)
          .sort((a, b) => b.lastAttackedAt - a.lastAttackedAt || b.occupants - a.occupants)
          .map((shelter) => ({
            x: shelter.x,
            y: shelter.y,
            selection: { kind: 'shelter', shelter },
            label: shelter.name,
            detail: `${headcount(shelter)}/${shelter.capacity}${shelter.overrun ? ' · overrun' : w.t - shelter.lastAttackedAt < 30 ? ' · under attack' : ''}`,
            icon: 'shelter',
          }));
      case 'finds':
        return w.finds
          .filter((f) => f.discovered && !f.collected)
          .map((f) => ({
            x: f.x,
            y: f.y,
            label: f.kind === 'equipment' ? 'Equipment' : 'Supplies',
            detail: where(f.x, f.y),
            icon: 'supply',
            info: { kind: 'find', find: f },
          }));
    }
  }

  /** Fingers on the map, for pinch and twist. */
  private readonly touches = new Map<number, { x: number; y: number }>();
  private gesture: {
    dist: number;
    angle: number;
    x: number;
    y: number;
  } | null = null;
  /** When the current two-finger gesture began and how much it has moved, to tell a tap from a pinch. */
  private gestureStart = { at: 0, moved: 0 };
  private lastTap = { at: 0, x: 0, y: 0 };
  /** Control groups: unit ids saved under a number key. */
  readonly groups = new Map<number, { squads: number[]; vehicles: number[] }>();
  private lastGroupKey = { n: -1, at: 0 };
  private cursorAt = 0;
  /** Lets the dock's group strip re-render when groups change. */
  onGroups: () => void = () => {};

  private touchState(): { dist: number; angle: number; x: number; y: number } {
    const [a, b] = [...this.touches.values()];
    return {
      dist: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }

  /** Two fingers: pinch zooms, twisting rotates, moving both pans. Returns true while one is going. */
  private onTouch(e: PointerEvent, kind: 'down' | 'move' | 'up'): boolean {
    if (e.pointerType !== 'touch') return false;
    if (kind === 'up') {
      this.touches.delete(e.pointerId);
      if (this.gesture) {
        // Lifting one finger ends the gesture; the other must lift too before anything else starts.
        if (this.touches.size === 0) {
          this.gesture = null;
          const quick = performance.now() - this.gestureStart.at < TWO_FINGER_TAP_MS && this.gestureStart.moved < 12;
          if (quick) this.zoomBy(e.offsetX, e.offsetY, 1 / DOUBLE_TAP_ZOOM);
          else this.renderer.snapRotation();
        }
        this.pointer = null;
        return true;
      }
      return false;
    }
    if (kind === 'down') this.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    else if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (this.touches.size < 2) return this.gesture !== null;
    const now = this.touchState();
    if (kind === 'down' || !this.gesture) {
      // A second finger cancels whatever the first one started.
      this.pointer = null;
      this.lasso = null;
      this.lassoArea = null;
      this.renderer.clearPreview();
      this.renderer.stopMotion();
      this.gesture = now;
      this.gestureStart = { at: performance.now(), moved: 0 };
      return true;
    }
    const g = this.gesture;
    this.gestureStart.moved += Math.hypot(now.x - g.x, now.y - g.y) + Math.abs(now.dist - g.dist);
    if (g.dist > 0) this.renderer.zoomAt(now.x, now.y, now.dist / g.dist);
    let turn = now.angle - g.angle;
    if (turn > Math.PI) turn -= Math.PI * 2;
    if (turn < -Math.PI) turn += Math.PI * 2;
    this.renderer.rotateBy(turn);
    this.renderer.pan(now.x - g.x, now.y - g.y);
    this.gesture = now;
    this.syncViewLabel();
    return true;
  }

  private onDown(canvas: HTMLCanvasElement, e: PointerEvent): void {
    canvas.setPointerCapture(e.pointerId);
    if (this.onTouch(e, 'down')) return;
    const g = this.renderer.screenToGround(e.offsetX, e.offsetY);
    if (e.button === 2) {
      this.pointer = {
        mode: 'orbit',
        startX: e.clientX,
        startY: e.clientY,
        px: e.clientX,
        py: e.clientY,
        moved: false,
      };
      return;
    }
    if (e.button === 1) {
      this.startPan(e.clientX, e.clientY, e.pointerType === 'mouse');
      return;
    }
    if (this.pending) {
      this.executePending(e.offsetX, e.offsetY);
      return;
    }
    if (this.tool === 'select' && this.unitMode === 'patrol' && e.button === 0) {
      const g0 = this.renderer.screenToGround(e.offsetX, e.offsetY);
      this.pointer = { mode: 'patrol', x: g0.x, y: g0.y };
      return;
    }
    switch (this.tool) {
      case 'select':
        this.pointer = {
          mode: 'press',
          px: e.clientX,
          py: e.clientY,
          lasso: false,
          shift: e.shiftKey,
          touch: e.pointerType === 'touch',
        };
        // Shift+drag circles an area; Shift+click queues an order. Which one it is shows once it moves.
        if (e.shiftKey) this.pointer.lasso = true;
        break;
      case 'area':
        this.pointer = {
          mode: 'press',
          px: e.clientX,
          py: e.clientY,
          lasso: true,
          shift: false,
          touch: e.pointerType === 'touch',
        };
        break;
      case 'barricade':
      case 'wall':
      case 'fallback':
        this.pointer = {
          mode: 'barricade',
          x: g.x,
          y: g.y,
          fortified: this.tool === 'wall',
          plan: this.tool === 'fallback',
        };
        break;
      case 'fireworks':
      case 'firebreak':
      case 'closeBridge':
      case 'vaccinate':
        if (this.sim.use(this.tool as AbilityId, g.x, g.y)) this.setTool('select');
        break;
      case 'corridor':
      case 'patrol':
        if (e.detail >= 2) this.finishRoute();
        else {
          this.route.push([g.x, g.y]);
          this.renderer.previewPath(this.route, ROUTE_COLOR[this.tool]);
        }
        break;
      case 'demolish':
        this.sim.demolish(g.x, g.y);
        this.pointer = { mode: 'demolish' };
        break;
      case 'car':
      case 'van':
      case 'bus':
      case 'apc':
      case 'heli':
      case 'decoy':
      case 'lorry': {
        const base = baseFor(this.sim.world, this.spawnRef, g.x, g.y);
        this.place({
          kind: 'vehicle',
          vehicle: this.tool,
          x: g.x,
          y: g.y,
          from: base.ref,
          cost: this.sim.vehicleCost(this.tool),
        });
        break;
      }
      default:
        this.place({
          kind: 'point',
          tool: this.tool as PointTool,
          x: g.x,
          y: g.y,
          cost: this.pointCost(this.tool),
          from: this.tool === 'squad' ? this.spawnRef : undefined,
        });
    }
  }

  private onMove(e: PointerEvent): void {
    if (this.onTouch(e, 'move')) return;
    if (e.pointerType === 'mouse') {
      this.updateCursor(e.target as HTMLElement, e.offsetX, e.offsetY);
      if (!this.pointer) this.updateEscortChip(e.offsetX, e.offsetY, e.clientX, e.clientY);
    }
    const g = this.renderer.screenToGround(e.offsetX, e.offsetY);
    const p = this.pointer;
    if (p?.mode === 'press' && Math.hypot(e.clientX - p.px, e.clientY - p.py) > DRAG_THRESHOLD_PX) {
      if (p.lasso) {
        const x0 = e.offsetX - (e.clientX - p.px);
        const y0 = e.offsetY - (e.clientY - p.py);
        this.pointer = {
          mode: 'ellipse',
          x0,
          y0,
          x1: e.offsetX,
          y1: e.offsetY,
        };
        this.lasso = this.circleOnScreen(this.pointer);
        this.lassoArea = this.circleOnGround(this.pointer);
      } else {
        this.startPan(p.px, p.py, e.pointerType === 'mouse');
        this.panTo(e.clientX, e.clientY);
      }
      return;
    }
    if (p?.mode === 'ellipse') {
      p.x1 = e.offsetX;
      p.y1 = e.offsetY;
      this.lasso = this.circleOnScreen(p);
      this.lassoArea = this.circleOnGround(p);
      return;
    }
    if (p?.mode === 'pan') {
      this.panTo(e.clientX, e.clientY);
      return;
    }
    if (p?.mode === 'orbit') {
      if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > DRAG_THRESHOLD_PX) {
        p.moved = true;
        this.renderer.stopMotion();
      }
      if (p.moved && e.clientX !== p.px) this.renderer.rotateBy((e.clientX - p.px) * ROTATE_RAD_PER_PX * (settings.invertX ? -1 : 1));
      if (p.moved && e.clientY !== p.py) this.renderer.tiltBy((e.clientY - p.py) * TILT_RAD_PER_PX);
      p.px = e.clientX;
      p.py = e.clientY;
      this.syncViewLabel();
      return;
    }
    if (p?.mode === 'patrol') {
      this.renderer.previewRadius(p.x, p.y, this.patrolRadiusFor(p, g), PATROL_COLOUR);
      return;
    }
    if (!p && this.tool === 'select' && this.unitMode === 'patrol') {
      this.renderer.previewRadius(g.x, g.y, this.defaultPatrolRadius(), PATROL_COLOUR);
    }
    if (p?.mode === 'barricade') {
      const cost = this.sim.barricadeCost(p.x, p.y, g.x, g.y) * (p.fortified ? 2 : 1);
      this.hoverCost = p.plan ? null : { supplies: cost };
      this.renderer.previewLine(p.x, p.y, g.x, g.y, p.plan || cost <= this.sim.world.stock.supplies);
      return;
    }
    if (this.tool === 'corridor' || this.tool === 'patrol') {
      this.renderer.previewPath([...this.route, [g.x, g.y]], ROUTE_COLOR[this.tool]);
      return;
    }
    this.hoverCost =
      this.tool === 'select' || this.tool === 'demolish' || this.tool === 'barricade' || this.tool === 'wall' || COMMAND_TOOLS.has(this.tool)
        ? null
        : VEHICLE_TOOLS.has(this.tool)
          ? this.sim.vehicleCost(this.tool as VehicleKind)
          : this.pointCost(this.tool as PointTool);
    this.aimRoute(g);
    if (p?.mode === 'demolish') this.sim.demolish(g.x, g.y);

    if (this.tool === 'squad' || ROLE_TOOLS.has(this.tool)) this.renderer.previewRadius(g.x, g.y, SQUAD.range, 0x4ea8ff);
    else if (TARGETED.has(this.tool)) {
      const radius = {
        fireworks: SIREN_PREVIEW_M / 2,
        firebreak: 6,
        closeBridge: ABILITY_SPEC.closeBridge.searchRadius,
        vaccinate: ABILITY_SPEC.vaccinate.radius,
      }[this.tool as Exclude<AbilityId, 'radio'>];
      this.renderer.previewRadius(g.x, g.y, radius, this.tool === 'vaccinate' ? 0x7bd88f : 0xffa040);
    } else if (this.tool === 'checkpoint') this.renderer.previewRadius(g.x, g.y, 4, 0xf2c94c, this.sim.canPlaceCheckpoint(g.x, g.y));
    else if (this.tool === 'demolish') this.renderer.previewRadius(g.x, g.y, DEMOLISH_RADIUS, 0xd04a3a);
    else if (STRUCTURE_TOOLS.has(this.tool)) {
      const look = STRUCTURE_PREVIEW[this.tool as StructureKind];
      this.renderer.previewRadius(g.x, g.y, look.radius, look.color, this.sim.canBuild(g.x, g.y));
    } else if (this.pending === 'defend') this.renderer.previewRadius(g.x, g.y, SQUAD.leash, 0x4ea8ff);
    else if (this.pending === 'army' && this.pendingRequest) {
      const radius = this.pendingRequest === 'strike' ? ARMY.strike.radius : this.pendingRequest === 'drone' ? ARMY.drone.radius : 30;
      this.renderer.previewRadius(g.x, g.y, radius, this.pendingRequest === 'strike' ? 0xff3030 : 0x8fd3ff);
    }
  }

  private onUp(e: PointerEvent): void {
    if (this.onTouch(e, 'up')) return;
    const p = this.pointer;
    this.pointer = null;
    if (p?.mode === 'pan') this.endPan();
    if (p?.mode === 'press') {
      if (this.isDoubleTap(e.offsetX, e.offsetY, p.touch)) this.zoomBy(e.offsetX, e.offsetY, DOUBLE_TAP_ZOOM);
      this.click(e.offsetX, e.offsetY, p.shift);
    }
    if (p?.mode === 'ellipse') {
      this.lassoArea = null;
      if (Math.hypot(p.x1 - p.x0, p.y1 - p.y0) < MIN_ELLIPSE_PX) {
        this.lasso = null;
        this.lassoArea = null;
        this.click(p.x0, p.y0, e.shiftKey);
      } else {
        this.finishLasso(this.circleOnGround(p));
        if (this.tool === 'area') this.setTool('select');
      }
    }
    if (p?.mode === 'patrol') {
      const g = this.renderer.screenToGround(e.offsetX, e.offsetY);
      const { squads, vehicles } = this.selectedUnits();
      this.sim.patrolArea(squads, vehicles, p.x, p.y, this.patrolRadiusFor(p, g));
      this.renderer.clearPreview();
      this.unitMode = 'move';
      this.onChange();
    }
    if (p?.mode === 'orbit' && !p.moved) this.releaseAll();
    if (p?.mode === 'orbit' && p.moved) this.renderer.snapRotation();
    if (p?.mode === 'barricade') {
      const g = this.renderer.screenToGround(e.offsetX, e.offsetY);
      const materials = this.sim.barricadeCost(p.x, p.y, g.x, g.y) * (p.fortified ? 2 : 1);
      if (p.plan) this.planFallback(p.x, p.y, g.x, g.y);
      else if (materials > 0)
        this.place({
          kind: 'barricade',
          x0: p.x,
          y0: p.y,
          x1: g.x,
          y1: g.y,
          cost: { supplies: materials },
          fortified: p.fortified,
        });
      this.hoverCost = null;
      this.renderer.clearPreview();
    }
  }

  /**
   * Left-click selects what's under the pointer. With units selected, clicking anywhere else
   * (ground, a building, an alert) sends them there instead; clicking another of your units
   * selects that one, except that an empty van selected picks up the squad clicked.
   */
  private click(px: number, py: number, shift = false): void {
    const sel = this.selection;
    const units = sel?.kind === 'group' && (sel.squads.some((s) => !s.dead) || sel.vehicles.some((v) => !v.dead));
    const squad = this.squadAtScreen(px, py);
    if (squad && sel?.kind === 'group') {
      const van = sel.vehicles.find((v) => v.kind === 'van' && !v.cargo && !v.dead);
      if (van) {
        this.sim.collect(van, squad);
        return;
      }
    }
    if (squad) {
      this.select({ kind: 'group', squads: [squad], vehicles: [], area: null });
      return this.followUnit(squad);
    }
    const vehicle = this.vehicleAtScreen(px, py);
    if (!vehicle && units) {
      this.command(px, py, shift);
      return;
    }
    if (vehicle) {
      this.select({
        kind: 'group',
        squads: [],
        vehicles: [vehicle],
        area: null,
      });
      return this.followUnit(vehicle);
    }
    const agent = this.agentAtScreen(px, py);
    this.onAgent(agent);
    if (agent) return;
    const route = this.layer === 'supplies' ? this.renderer.routeAtScreen(px, py, this.sim.world) : undefined;
    if (route) return this.select({ kind: 'route', route });
    const alert = this.renderer.alertAtScreen(px, py, this.getAlerts());
    if (alert) return this.onInfo({ kind: 'alert', alert });
    const find = this.renderer.findAtScreen(px, py);
    if (find) return this.onInfo({ kind: 'find', find });
    const structure = this.structureAtScreen(px, py);
    if (structure) return this.select({ kind: 'structure', structure });
    const shelter = this.renderer.shelterAtScreen(px, py);
    if (shelter) return this.select({ kind: 'shelter', shelter });
    const home = this.renderer.homeAtScreen(px, py);
    if (home) return this.select({ kind: 'home', home });
    this.select(null);
  }

  /**
   * Sends the selected units to a point: squads hold it (or run supplies from a producing building
   * clicked), vehicles drive there (a bus starts collecting residents around it).
   */
  private command(px: number, py: number, append = false): void {
    const sel = this.selection;
    if (sel?.kind !== 'group') return;
    if (this.unitMode === 'escort') {
      const civ = this.civilianAtScreen(px, py, AGENT_PICK_PX * 2.5);
      if (civ >= 0) this.escortNow(civ);
      else this.sim.world.say('info', 'warn', 'Click a person to escort');
      return;
    }
    const g = this.renderer.screenToGround(px, py);
    const vehicles = sel.vehicles.filter((v) => !v.dead);
    const squads = sel.squads.filter((s) => !s.dead);
    if (!append) this.recordMoveUndo(squads, vehicles);
    if (vehicles.length && this.sim.drive(vehicles, g.x, g.y, append) > 0 && !append) this.follow(vehicles[0], g);
    if (squads.length === 0) return;
    const shelter = append ? undefined : this.renderer.shelterAtScreen(px, py);
    // A building not yet ours: the squads go in and clear it.
    if (shelter && !shelter.secured && this.sim.clearBuilding(squads, shelter) > 0) return;
    this.sim.orderDefend(squads, g.x, g.y, append);
  }

  /** The selected units, alive. */
  private selectedUnits(): { squads: Squad[]; vehicles: Vehicle[] } {
    const sel = this.selection;
    if (sel?.kind !== 'group') return { squads: [], vehicles: [] };
    return { squads: sel.squads.filter((s) => !s.dead), vehicles: sel.vehicles.filter((v) => !v.dead) };
  }

  /** The patrol circle's size: dragged out, or the selected units' current one for a click. */
  private patrolRadiusFor(p: { x: number; y: number }, g: { x: number; y: number }): number {
    const dragged = Math.hypot(g.x - p.x, g.y - p.y);
    return dragged < PATROL_RADIUS[0] ? this.defaultPatrolRadius() : Math.min(PATROL_RADIUS[1], dragged);
  }

  private defaultPatrolRadius(): number {
    const { squads, vehicles } = this.selectedUnits();
    return squads[0]?.patrolRadius ?? vehicles[0]?.patrolRadius ?? SQUAD.leash;
  }

  /** The order bar's job buttons: some act at once, some change what the next click does. */
  setUnitMode(mode: UnitMode): void {
    const { squads, vehicles } = this.selectedUnits();
    if (mode === 'gather') {
      this.sim.gather(squads, vehicles);
      mode = 'move';
    } else if (mode === 'scout') {
      this.sim.scout(squads, vehicles);
      mode = 'move';
    }
    this.unitMode = mode;
    this.onChange();
  }

  /** The nearest visible person to a screen point, for escorting. */
  private civilianAtScreen(px: number, py: number, radius = AGENT_PICK_PX * 1.6): number {
    const w = this.sim.world;
    let best = -1;
    let bestD = radius;
    for (const c of w.civilians) {
      if (c.dead || w.visible[w.grid.cellAt(c.x, c.y)] !== 1) continue;
      const p = this.renderer.groundToScreen(c.x, c.y, 1.2);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bestD) {
        best = c.id;
        bestD = d;
      }
    }
    return best;
  }

  /** With units selected, hovering over people offers to escort them, as a button by the cursor. */
  private updateEscortChip(px: number, py: number, clientX: number, clientY: number): void {
    const { squads, vehicles } = this.selectedUnits();
    const fighters = squads.length > 0 || vehicles.some((v) => v.kind !== 'bus' && v.kind !== 'lorry');
    const civ = fighters && this.tool === 'select' && !this.pending ? this.civilianAtScreen(px, py) : -1;
    const chip = document.getElementById('escort-chip');
    if (!chip) return;
    if (civ < 0) {
      if (this.escortTarget >= 0) this.hideEscortChip();
      return;
    }
    this.escortTarget = civ;
    chip.hidden = false;
    chip.style.left = `${clientX + 14}px`;
    chip.style.top = `${clientY - 34}px`;
  }

  private hideEscortChip(): void {
    this.escortTarget = -1;
    const chip = document.getElementById('escort-chip');
    if (chip) chip.hidden = true;
  }

  /** Escorts the person under the chip (or one clicked in Escort mode). */
  escortNow(civilian = this.escortTarget): void {
    const { squads, vehicles } = this.selectedUnits();
    if (civilian < 0 || squads.length + vehicles.length === 0) return;
    this.sim.escort(squads, vehicles, civilian);
    this.unitMode = 'move';
    this.hideEscortChip();
    this.onChange();
  }

  /** Lets the player take back a move order: everyone heads back to where they were posted. */
  private recordMoveUndo(squads: Squad[], vehicles: Vehicle[]): void {
    if (squads.length + vehicles.length === 0) return;
    const posts = squads.map((s) => ({ s, x: s.postX, y: s.postY }));
    const spots = vehicles.map((v) => ({
      v,
      x: v.post?.x ?? v.x,
      y: v.post?.y ?? v.y,
    }));
    recordUndo('move', () => {
      for (const p of posts) if (!p.s.dead) this.sim.orderDefend([p.s], p.x, p.y);
      for (const p of spots) if (!p.v.dead) this.sim.drive([p.v], p.x, p.y);
    });
  }

  /** The camera keeps a unit centred until the player moves the camera themselves. */
  followUnit(unit: Squad | Vehicle): void {
    this.renderer.follow(() => (unit.dead ? null : unit));
  }

  private startPan(x: number, y: number, mouse: boolean): void {
    this.renderer.stopMotion();
    this.pointer = {
      mode: 'pan',
      px: x,
      py: y,
      mouse,
      latch: mouse ? null : 'free',
      drift: 0,
      samples: [{ t: performance.now(), x, y }],
    };
  }

  /**
   * Pans by the pointer's movement. A mouse drag that sets off nearly straight sticks to that axis
   * until it clearly heads off it, which makes long straight pans along streets easy.
   */
  private panTo(x: number, y: number): void {
    const p = this.pointer;
    if (p?.mode !== 'pan') return;
    let dx = x - p.px;
    let dy = y - p.py;
    p.px = x;
    p.py = y;
    const start = p.samples[0];
    if (p.latch === null && Math.hypot(x - start.x, y - start.y) > DRAG_THRESHOLD_PX * 3) {
      const a = Math.atan2(Math.abs(y - start.y), Math.abs(x - start.x));
      p.latch = a < LATCH_RAD ? 'x' : a > Math.PI / 2 - LATCH_RAD ? 'y' : 'free';
    }
    if (p.latch === 'x' || p.latch === 'y') {
      p.drift += p.latch === 'x' ? dy : dx;
      if (Math.abs(p.drift) > LATCH_BREAK_PX) p.latch = 'free';
      else if (p.latch === 'x') dy = 0;
      else dx = 0;
    }
    this.renderer.pan(dx, dy);
    const now = performance.now();
    p.samples.push({ t: now, x, y });
    while (p.samples.length > 2 && now - p.samples[0].t > FLING_WINDOW_MS) p.samples.shift();
  }

  /** A pan released while still moving carries on as a flick. */
  private endPan(): void {
    const p = this.pointer;
    if (p?.mode !== 'pan') return;
    const a = p.samples[0];
    const b = p.samples[p.samples.length - 1];
    const dt = b.t - a.t;
    if (dt <= 0 || performance.now() - b.t > FLING_WINDOW_MS) return;
    let vx = (b.x - a.x) / dt;
    let vy = (b.y - a.y) / dt;
    if (p.latch === 'x') vy = 0;
    if (p.latch === 'y') vx = 0;
    this.renderer.fling(vx, vy);
  }

  private isDoubleTap(x: number, y: number, touch: boolean): boolean {
    const now = performance.now();
    const double = touch && now - this.lastTap.at < DOUBLE_TAP_MS && Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < DOUBLE_TAP_PX;
    this.lastTap = double ? { at: 0, x: 0, y: 0 } : { at: now, x, y };
    return double;
  }

  /** Zooms smoothly towards a screen point. */
  zoomBy(px: number, py: number, factor: number): void {
    const g = this.renderer.screenToGround(px, py);
    this.renderer.flyTo(g.x, g.y, this.renderer.zoom * factor);
  }

  /** Saves the selected units under a number key. */
  assignGroup(n: number): void {
    const sel = this.selection;
    if (sel?.kind !== 'group') return;
    const squads = sel.squads.filter((s) => !s.dead).map((s) => s.id);
    const vehicles = sel.vehicles.filter((v) => !v.dead).map((v) => v.id);
    if (squads.length + vehicles.length === 0) return;
    this.groups.set(n, { squads, vehicles });
    this.sim.world.say('info', 'info', `Group ${n}: ${squads.length + vehicles.length} unit${squads.length + vehicles.length > 1 ? 's' : ''}`);
    this.onGroups();
  }

  /** The living units of a group, or null if it has none left. */
  groupUnits(n: number): { squads: Squad[]; vehicles: Vehicle[] } | null {
    const g = this.groups.get(n);
    if (!g) return null;
    const w = this.sim.world;
    const squads = w.squads.filter((s) => !s.dead && g.squads.includes(s.id));
    const vehicles = w.vehicles.filter((v) => !v.dead && g.vehicles.includes(v.id));
    return squads.length + vehicles.length > 0 ? { squads, vehicles } : null;
  }

  /** Selects a group; selecting it again straight away also flies to it. */
  recallGroup(n: number): boolean {
    const units = this.groupUnits(n);
    if (!units) return false;
    this.setTool('select');
    this.select({ kind: 'group', ...units, area: null });
    const now = performance.now();
    if (this.lastGroupKey.n === n && now - this.lastGroupKey.at < GROUP_DOUBLE_MS) {
      const all = [...units.squads, ...units.vehicles];
      if (all.length === 1) this.followUnit(all[0]);
      else this.flyTo(all.reduce((t, u) => t + u.x, 0) / all.length, all.reduce((t, u) => t + u.y, 0) / all.length);
    }
    this.lastGroupKey = { n, at: now };
    return true;
  }

  /** Shows what a click would do, as the pointer. */
  private updateCursor(canvas: HTMLElement, px: number, py: number): void {
    const now = performance.now();
    if (now - this.cursorAt < CURSOR_CHECK_MS) return;
    this.cursorAt = now;
    canvas.style.cursor = this.cursorFor(px, py);
  }

  private cursorFor(px: number, py: number): string {
    if (this.pointer?.mode === 'pan') return 'grabbing';
    if (this.pending || this.tool !== 'select') return 'crosshair';
    if (this.squadAtScreen(px, py) || this.vehicleAtScreen(px, py)) return 'pointer';
    const sel = this.selection;
    const units = sel?.kind === 'group' && (sel.squads.some((s) => !s.dead) || sel.vehicles.some((v) => !v.dead));
    if (units) {
      if (this.unitMode === 'escort') return this.civilianAtScreen(px, py, AGENT_PICK_PX * 2.5) >= 0 ? CURSOR.escort : 'not-allowed';
      const shelter = this.renderer.shelterAtScreen(px, py);
      if (shelter && !shelter.secured && sel.squads.some((s) => !s.dead)) return CURSOR.clear;
      const g = this.renderer.screenToGround(px, py);
      const cell = this.sim.world.grid.cellAt(g.x, g.y);
      return cell >= 0 && this.sim.world.grid.nearestOpen(cell, 4) >= 0 ? CURSOR.move : 'not-allowed';
    }
    if (this.renderer.shelterAtScreen(px, py) || this.renderer.homeAtScreen(px, py)) return 'pointer';
    return 'grab';
  }

  /**
   * Sends the selected units to a map marker (a find, an alert): squads hold that spot and
   * vehicles drive there. Returns false when no units are selected, so the marker opens instead.
   */
  sendSelectedTo(x: number, y: number): boolean {
    const sel = this.selection;
    if (sel?.kind !== 'group') return false;
    const squads = sel.squads.filter((s) => !s.dead);
    const vehicles = sel.vehicles.filter((v) => !v.dead);
    if (squads.length === 0 && vehicles.length === 0) return false;
    if (vehicles.length) this.sim.drive(vehicles, x, y);
    if (squads.length) this.sim.orderDefend(squads, x, y);
    return true;
  }

  /** Right-click: let go of everything, back to plain selecting. */
  private releaseAll(): void {
    this.lasso = null;
    this.lassoArea = null;
    this.onAgent(null);
    this.setTool('select');
    this.select(null);
  }

  /** The supply node under the pointer: a shelter, the command post's building, or a stocked structure. */
  private nodeAtScreen(px: number, py: number, g: { x: number; y: number }): string | null {
    const w = this.sim.world;
    const shelter = this.renderer.shelterAtScreen(px, py) ?? this.sim.shelterAt(g.x, g.y);
    if (shelter) return isHqShelter(w, shelter) ? 'hq' : `s:${shelter.id}`;
    const home = this.renderer.homeAtScreen(px, py);
    if (home && w.hqBuilding?.kind === 'home' && w.hqBuilding.id === home.id) return 'hq';
    const near = nodes(w)
      .filter((n) => !n.ref.startsWith('v:'))
      .find((n) => Math.hypot(n.x - g.x, n.y - g.y) < 12);
    return near?.ref ?? null;
  }

  private executePending(px: number, py: number): void {
    const sel = this.selection;
    const order = this.pending;
    this.pending = null;
    this.routePreview = null;
    this.renderer.clearPreview();
    if (order === 'route' && this.routeDraft) {
      const g = this.renderer.screenToGround(px, py);
      const to = this.nodeAtScreen(px, py, g);
      const draft = this.routeDraft;
      this.routeDraft = null;
      if (!to) {
        this.sim.world.say('info', 'warn', 'Click a building that holds supplies: a shelter, the command post or a depot');
        return this.onChange();
      }
      const route = this.sim.addRoute(draft.from, to, draft.resource);
      if (route) this.select({ kind: 'route', route });
      else this.sim.world.say('info', 'warn', "A route can't start and end at the same place");
      return this.onChange();
    }
    if (order === 'army' && this.pendingRequest) {
      const g = this.renderer.screenToGround(px, py);
      this.sim.requestArmy(this.pendingRequest, g.x, g.y);
      this.pendingRequest = null;
      this.onChange();
      return;
    }
    if (sel?.kind !== 'group') return this.onChange();
    const g = this.renderer.screenToGround(px, py);
    const shelter = this.renderer.shelterAtScreen(px, py) ?? this.sim.shelterAt(g.x, g.y);
    const squad = this.squadAtScreen(px, py);
    const van = sel.vehicles.find((v) => v.kind === 'van' && !v.cargo && !v.dead);
    if (order === 'drive' && squad && van) this.sim.collect(van, squad);
    else if (order === 'drive') {
      this.recordMoveUndo(
        [],
        sel.vehicles.filter((v) => !v.dead),
      );
      this.sim.drive(sel.vehicles, g.x, g.y);
    } else if (order === 'defend') {
      this.recordMoveUndo(
        sel.squads.filter((s) => !s.dead),
        [],
      );
      this.sim.orderDefend(sel.squads, g.x, g.y);
    } else if (order === 'supply' && shelter) this.sim.orderSupplyRun(sel.squads, shelter);
    else if (order === 'send-to' && shelter && sel.area) {
      const area = sel.area;
      const before = this.sim.snapshotArea(area);
      this.sim.setAreaDirective(area, 'shelter', shelter.id);
      recordUndo('area order', () => this.sim.restoreArea(before));
    } else {
      this.sim.world.say('info', 'warn', 'Click a shelter for that order');
      return this.onChange();
    }
    // The order is given: the selection's order bar has done its job.
    this.select(null);
  }

  /** The selection circle as a ground polygon: centred where the drag began, out to the pointer. */
  private circleOnGround(drag: { x0: number; y0: number; x1: number; y1: number }): Pt[] {
    const c = this.renderer.screenToGround(drag.x0, drag.y0);
    const edge = this.renderer.screenToGround(drag.x1, drag.y1);
    // Orders are local: a circle can't cover the city.
    const r = Math.min(MAX_AREA_RADIUS_M, Math.hypot(edge.x - c.x, edge.y - c.y));
    const out: Pt[] = [];
    for (let i = 0; i < ELLIPSE_POINTS; i++) {
      const a = (i / ELLIPSE_POINTS) * Math.PI * 2;
      out.push([c.x + Math.cos(a) * r, c.y + Math.sin(a) * r]);
    }
    return out;
  }

  /** The same circle in screen pixels, for drawing while dragging (an ellipse in the tilted view). */
  private circleOnScreen(drag: { x0: number; y0: number; x1: number; y1: number }): { x: number; y: number }[] {
    return this.circleOnGround(drag).map(([x, y]) => this.renderer.groundToScreen(x, y));
  }

  private finishLasso(area: Pt[]): void {
    this.lasso = null;
    this.lassoArea = null;
    if (area.length < 3) return;
    const squads = this.sim.world.squads.filter((s) => !s.dead && pointInPolygon(s.x, s.y, area));
    const vehicles = this.sim.world.vehicles.filter((v) => !v.dead && pointInPolygon(v.x, v.y, area));
    this.select({ kind: 'group', squads, vehicles, area });
  }

  /**
   * From the Units tray: a crew is planned at the chosen base straight away; a vehicle becomes a
   * placement tool, so the next click on the map plans where it drives.
   */
  commission(unit: 'crew' | VehicleKind): void {
    // A lorry needs no destination: it waits at its base for supply runs.
    if (unit === 'lorry') {
      const base = baseFor(this.sim.world, this.spawnRef, this.sim.world.hq.x, this.sim.world.hq.y);
      this.place({
        kind: 'vehicle',
        vehicle: 'lorry',
        x: base.x,
        y: base.y,
        from: base.ref,
        cost: this.sim.vehicleCost('lorry'),
      });
      return;
    }
    if (unit !== 'crew') {
      this.setTool(unit);
      return;
    }
    const base = baseFor(this.sim.world, this.spawnRef, this.sim.world.hq.x, this.sim.world.hq.y);
    this.place({
      kind: 'crew',
      x: base.x,
      y: base.y,
      from: base.ref,
      cost: CREW.cost,
    });
  }

  /** A barricade line that waits, unbuilt and unpaid, until zombies come near it. */
  private planFallback(x0: number, y0: number, x1: number, y1: number): void {
    if (Math.hypot(x1 - x0, y1 - y0) < 3) return;
    const x = (x0 + x1) / 2;
    const y = (y0 + y1) / 2;
    const radius = Math.hypot(x1 - x0, y1 - y0) / 2 + FALLBACK_TRIGGER_M;
    const fortified = this.sim.unlocked('fortifiedWall');
    const label = `${fortified ? 'Fortified fallback' : 'Fallback'} line ${this.sim.world.places.describe(x, y)}`;
    if (this.sim.addPlan({ kind: 'threat', x, y, radius }, { kind: 'barricade', x0, y0, x1, y1, fortified }, label)) {
      this.sim.world.say('info', 'good', `Planned: ${label}. It is built when zombies come within ${FALLBACK_TRIGGER_M} m`, { x, y });
    }
  }

  /** Drops whatever is in progress: a pending order, a route, the current tool. */
  cancel(): void {
    this.pending = null;
    this.pendingRequest = null;
    this.route = [];
    this.routePreview = null;
    this.renderer.clearPreview();
    this.setTool('select');
  }

  /** Finishes the corridor or patrol route being drawn. */
  finishRoute(): void {
    const points = this.route;
    this.route = [];
    this.renderer.clearPreview();
    if (this.tool === 'corridor' && points.length >= 2) {
      if (this.sim.addCorridor(points)) this.sim.world.say('info', 'good', 'Evacuation corridor marked: vehicles will keep to it');
    } else if (this.tool === 'patrol' && points.length >= 1) {
      const sel = this.selection;
      const squads = sel?.kind === 'group' ? sel.squads.filter((s) => !s.dead) : [];
      if (squads.length === 0) this.sim.world.say('info', 'warn', 'Select squads first, then draw their patrol route');
      else
        this.sim.setPatrol(
          squads,
          points.map(([x, y]) => ({ x, y })),
        );
    }
    this.setTool('select');
  }

  /** Drafts the placement when confirming is on; otherwise gives the order straight away. */
  private place(draft: Draft): void {
    if (!settings.confirmPlacements) {
      this.execute(draft);
      return;
    }
    if (draft.kind === 'vehicle' && !this.sim.world.grid.open(this.sim.world.grid.nearestOpen(this.sim.world.grid.cellAt(draft.x, draft.y), 6))) {
      this.sim.world.say('info', 'warn', "A vehicle can't get there");
      return;
    }
    if (draft.kind === 'point' && !this.canPlace(draft)) {
      this.sim.world.say('info', 'warn', draft.tool === 'checkpoint' ? 'Checkpoints go on open ground near the cordon' : 'That needs open ground inside the cordon');
      return;
    }
    this.drafts.push(draft);
    this.onChange();
  }

  private canPlace(d: Extract<Draft, { kind: 'point' }>): boolean {
    if (d.tool === 'checkpoint') return this.sim.canPlaceCheckpoint(d.x, d.y);
    return this.sim.canBuild(d.x, d.y);
  }

  /** `pan`: follow the order with the camera. */
  private execute(d: Draft, pan = true): void {
    const from = this.orderOrigin();
    const follow = (start: { x: number; y: number }, to: { x: number; y: number }) => pan && this.follow(start, to);
    if (d.kind === 'crew') {
      this.sim.recruitCrew(d.from);
    } else if (d.kind === 'vehicle') {
      const v = this.sim.commissionVehicle(d.vehicle, d.from);
      if (v && this.sim.drive([v], d.x, d.y) > 0) follow(v, d);
    } else if (d.kind === 'barricade') {
      if (this.sim.placeBarricadeLine(d.x0, d.y0, d.x1, d.y1, d.fortified) > 0) follow(from, { x: (d.x0 + d.x1) / 2, y: (d.y0 + d.y1) / 2 });
    } else if (d.tool === 'squad' || d.tool === 'militia' || d.tool === 'sniper' || d.tool === 'k9') {
      const squad = this.sim.placeSquad(d.x, d.y, d.from, d.tool === 'squad' ? 'regular' : d.tool);
      if (squad) follow(squad, d);
    } else if (d.tool === 'checkpoint') {
      if (this.sim.placeCheckpoint(d.x, d.y)) follow(from, d);
    } else if (this.sim.build(d.tool, d.x, d.y)) {
      follow(from, d);
    }
  }

  /** Pays for and orders every draft, in the order they were drawn; the camera follows the first. */
  confirmDrafts(): void {
    const drafts = this.drafts;
    this.drafts = [];
    drafts.forEach((d, i) => this.execute(d, i === 0));
    this.onChange();
  }

  undoDraft(): void {
    if (this.drafts.pop()) this.onChange();
  }

  removeDraft(index: number): void {
    this.drafts.splice(index, 1);
    this.onChange();
  }

  clearDrafts(): void {
    this.drafts = [];
    this.onChange();
  }

  pointCost(tool: PointTool): Cost {
    if (tool === 'squad') return this.sim.squadCost;
    if (tool === 'militia' || tool === 'sniper' || tool === 'k9') return this.sim.roleCost(tool);
    if (tool === 'checkpoint') return COST.checkpoint;
    return structureCost(this.sim.world, tool);
  }

  get spawnRef(): string | undefined {
    return baseList(this.sim.world).some((b) => b.ref === this.spawnFrom) ? this.spawnFrom : 'hq';
  }

  /** Picking a base marker on the map while recruiting. */
  pickBase(ref: string): void {
    this.spawnFrom = ref;
    const b = baseList(this.sim.world).find((x) => x.ref === ref);
    if (b) this.sim.world.say('info', 'info', `New units will set out from ${b.ref === 'hq' ? 'the command post' : b.name}`);
  }

  /**
   * Keeps the aiming arc up to date: from the selected unit while a drive or defend order waits,
   * or from the base a new squad would set out from.
   */
  private aimRoute(g: { x: number; y: number }): void {
    if (this.tool === 'squad' || ROLE_TOOLS.has(this.tool) || VEHICLE_TOOLS.has(this.tool)) {
      this.routePreview = {
        from: baseFor(this.sim.world, this.spawnRef, g.x, g.y),
        to: g,
      };
      return;
    }
    const sel = this.selection;
    const unit =
      sel?.kind === 'group' ? (this.pending === 'drive' ? sel.vehicles.find((v) => !v.dead) : this.pending === 'defend' ? sel.squads.find((s) => !s.dead) : undefined) : undefined;
    this.routePreview = unit ? { from: unit, to: g } : null;
  }

  /** Where the crew that will take a new construction order sets out from: the nearest free crew, else a base. */
  private orderOrigin(): { x: number; y: number } {
    const w = this.sim.world;
    const free = w.crews.filter((c) => !c.dead && (c.state === 'idle' || c.state === 'return'));
    if (free.length > 0) return free[0];
    return w.hq;
  }

  /**
   * Pans so the unit's starting point is on screen alongside where it is going, zooming out
   * only if the two don't fit.
   */
  private follow(from: { x: number; y: number }, to: { x: number; y: number }): void {
    if (!settings.followOrders) return;
    const r = this.renderer;
    const a = r.groundToScreen(from.x, from.y);
    const b = r.groundToScreen(to.x, to.y);
    const width = window.innerWidth;
    const height = window.innerHeight;
    const inView = (p: { x: number; y: number }) => p.x > width * 0.15 && p.x < width * 0.85 && p.y > height * 0.15 && p.y < height * 0.8;
    if (inView(a)) return;
    const span = Math.max(Math.abs(a.x - b.x) / (width * FOLLOW_MARGIN), Math.abs(a.y - b.y) / (height * FOLLOW_MARGIN), 1);
    r.flyTo((from.x + to.x) / 2, (from.y + to.y) / 2, r.zoom / span);
  }

  private squadAtScreen(px: number, py: number): Squad | undefined {
    return this.nearestOnScreen(this.sim.world.squads.filter((s) => !s.inside), px, py);
  }

  /** The visible person, zombie or work crew nearest a screen point, picked at chest height. */
  private agentAtScreen(px: number, py: number): AgentSubject | null {
    const w = this.sim.world;
    let best: AgentSubject | null = null;
    let bestD = AGENT_PICK_PX;
    const consider = (subject: AgentSubject) => {
      const p = this.renderer.groundToScreen(subject.who.x, subject.who.y, 1.2);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bestD) {
        best = subject;
        bestD = d;
      }
    };
    for (const z of w.zombies) if (!z.dead && z.visible) consider({ kind: 'zombie', who: z });
    for (const c of w.civilians) if (!c.dead && w.visible[w.grid.cellAt(c.x, c.y)] === 1) consider({ kind: 'civilian', who: c });
    for (const c of w.crews) if (!c.dead) consider({ kind: 'crew', who: c });
    return best;
  }

  private structureAtScreen(px: number, py: number): Structure | undefined {
    return this.nearestOnScreen(
      this.sim.world.structures.filter((s) => !s.dead && s.kind !== 'siren'),
      px,
      py,
    );
  }

  private vehicleAtScreen(px: number, py: number): Vehicle | undefined {
    return this.nearestOnScreen(this.sim.world.vehicles, px, py);
  }

  private nearestOnScreen<T extends { x: number; y: number; dead: boolean }>(units: T[], px: number, py: number): T | undefined {
    let best: T | undefined;
    let bestD = PICK_RADIUS_PX;
    for (const u of units) {
      const p = this.renderer.groundToScreen(u.x, u.y);
      const d = Math.hypot(p.x - px, p.y - py);
      if (!u.dead && d < bestD) {
        best = u;
        bestD = d;
      }
    }
    return best;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.getElementById('game-menu')?.hidden === false) return;
    const digit = /^Digit([1-9])$/.exec(e.code);
    if (digit) {
      const n = Number(digit[1]);
      if (e.shiftKey) return this.assignGroup(n);
      if (this.recallGroup(n)) return;
    }
    const tool = TOOL_KEYS[e.key];
    if (tool) {
      this.setTool(tool);
      return;
    }
    const w = this.sim.world;
    switch (e.key.toLowerCase()) {
      case ' ':
        e.preventDefault();
        if (w.status === 'preparing') this.sim.begin();
        else this.setSpeed(this.speed === 0 ? this.pausedSpeed : 0);
        break;
      case 'enter':
        if (this.route.length > 0) this.finishRoute();
        else if (this.drafts.length > 0) this.confirmDrafts();
        else if (w.status === 'preparing') this.sim.begin();
        break;
      case 'backspace':
        e.preventDefault();
        this.undoDraft();
        break;
      case 'tab':
        e.preventDefault();
        this.cycleTo(this.cycleKind, e.shiftKey);
        break;
      case 'w':
      case 'arrowup':
      case 's':
      case 'arrowdown':
      case 'a':
      case 'arrowleft':
      case 'd':
      case 'arrowright':
        e.preventDefault();
        if (!this.panKeys.has(e.key.toLowerCase())) this.panKeys.set(e.key.toLowerCase(), performance.now());
        break;
      case 'q':
        this.renderer.rotate(-1);
        break;
      case 'n':
        this.renderer.resetNorth();
        break;
      case 'e':
        this.renderer.rotate(1);
        break;
      case 'v':
        this.toggleView();
        break;
      case 'pageup':
        e.preventDefault();
        this.renderer.tiltBy(-KEY_TILT_RAD);
        this.syncViewLabel();
        break;
      case 'pagedown':
        e.preventDefault();
        this.renderer.tiltBy(KEY_TILT_RAD);
        this.syncViewLabel();
        break;
      case 'f':
        this.renderer.fit();
        break;
      case 'm':
        this.onToggleArmy();
        break;
      case 'k':
        this.onToggleCapabilities();
        break;
      case 'l': {
        const order: (MapLayer | null)[] = [null, 'wards', 'supplies', 'threat', 'vision', 'plans'];
        this.toggleLayer(order[(order.indexOf(this.layer) + 1) % order.length] ?? null);
        break;
      }
      case 'b':
        this.onTray('build');
        break;
      case 'u':
        this.onTray('units');
        break;
      case 'r':
        this.setTool(this.tool === 'area' ? 'select' : 'area');
        break;
      case 'c':
        this.onTray('command');
        break;
      case 'o':
        this.debug = DEBUG_OVERLAYS[(DEBUG_OVERLAYS.indexOf(this.debug) + 1) % DEBUG_OVERLAYS.length];
        w.say('info', 'info', `Debug overlay: ${this.debug}`);
        break;
      case 'escape': {
        if (document.getElementById('tray')?.hidden === false) {
          this.onTray(null);
          break;
        }
        if (this.drafts.length > 0) {
          this.clearDrafts();
          break;
        }
        if (this.route.length > 0) {
          this.route = [];
          this.renderer.clearPreview();
        }
        const idle = !this.selection && this.tool === 'select' && !this.pending && !this.pointer && document.getElementById('agent-card')?.hidden !== false;
        this.onAgent(null);
        this.lasso = null;
        this.lassoArea = null;
        this.pointer = null;
        this.select(null);
        this.setTool('select');
        if (idle) this.onMenu();
        break;
      }
    }
  }
}
