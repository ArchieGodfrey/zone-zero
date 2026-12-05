import { nodeByRef, nodes, wantOf } from '../sim/supplies.ts';
import { RESOURCES, type Resource } from '../sim/types.ts';
import { zombieClusters } from '../sim/hotspots.ts';
import {
  Color,
  ColorManagement,
  DirectionalLight,
  HemisphereLight,
  LinearSRGBColorSpace,
  PCFSoftShadowMap,
  Scene,
  WebGLRenderer,
} from 'three';
import type { Pt } from '../map/types.ts';
import { approachFrom, waveRoute } from '../sim/setpieces.ts';
import { nestRange, towerVision } from '../sim/defences.ts';
import { GUN_NEST, NIGHT as NIGHT_RULES, SETPIECES, SIREN_PREVIEW_M, SUPPORT, SQUAD, VEHICLES, VISION, WATCHTOWER, type StructureKind } from '../sim/config.ts';
import type { Hotspot } from '../sim/hotspots.ts';
import { findPath } from '../sim/pathfind.ts';
import { pointInPolygon } from '../map/geom.ts';
import { directiveAtCell } from '../sim/directives.ts';
import { routeTargets } from '../sim/zombies.ts';
import type { Find, Home, Shelter, Squad, Structure, SupplyRoute, Vehicle, World } from '../sim/world.ts';
import { Agents } from './agents.ts';
import { FogClouds } from './fog.ts';
import { Badges, CRITICAL, FIND_MARKER_Z } from './badges.ts';
import { Buildings } from './buildings.ts';
import { CameraRig } from './camera.ts';
import { minuteOfDay } from '../sim/clock.ts';
import { baseFor } from '../sim/logistics.ts';
import { settings } from '../ui/settings.ts';
import { Ground, type DebugOverlay } from './ground.ts';
import { ALERT_COLOR, COLOR, STRUCTURE_COLOR, WORLD } from './palette.ts';
import { Sketch } from './sketch.ts';
import { Trees } from './trees.ts';
import { Units } from './units.ts';
import { Doors } from './doors.ts';
import { lookDirection, type Looker } from '../sim/vision.ts';
import type { Draft } from '../ui/drafts.ts';
import type { Base } from '../sim/logistics.ts';

export type { DebugOverlay };

export type Selection =
  | { kind: 'shelter'; shelter: Shelter }
  | { kind: 'home'; home: Home }
  /** A lassoed area (ground polygon) and the units inside it, or units picked by clicking. */
  | { kind: 'group'; squads: Squad[]; vehicles: Vehicle[]; area: Pt[] | null }
  | { kind: 'route'; route: SupplyRoute }
  | { kind: 'structure'; structure: Structure }
  | null;

/** A lens over the map that shows one kind of information and hides the markers of the others. */
export type MapLayer = 'supplies' | 'threat' | 'vision' | 'wards';

export interface View {
  debug: DebugOverlay;
  selection: Selection;
  alerts: Hotspot[];
  /** The lasso being drawn, in screen pixels, and the same circle on the ground. */
  lasso: { x: number; y: number }[] | null;
  lassoArea: Pt[] | null;
  /** Placements awaiting confirmation. */
  drafts: readonly Draft[];
  /** While recruiting: the bases units can set out from, and which one is chosen ('nearest' for none). */
  bases: { list: readonly Base[]; chosen: string } | null;
  /** Animations hold still while paused. */
  paused: boolean;
  /** While choosing where a unit should go: from the unit to the pointer. */
  routePreview: { from: { x: number; y: number }; to: { x: number; y: number } } | null;
  layer: MapLayer | null;
}

// Palette colours are authored as the exact sRGB values to show; skip linear conversion.
ColorManagement.enabled = false;

const FLIGHT_MS = 450;
const ROTATE_MS = 320;
const PICK_ALERT_PX = 26;
const PICK_FIND_PX = 20;
const MAX_ZOOM = 40;
const MAX_PIXEL_RATIO = 2;
const PULSE_MS = 1200;
const PULSE_MIN_PX = 14;
const PULSE_GROW_PX = 30;
const SHADOW_MAP = 2048;
const SHADOW_MIN_M = 80;
const SHADOW_MAX_M = 1400;
const SUN_DISTANCE = 700;
const HORIZON_FADE_RAD = (10 * Math.PI) / 180;
const LOW_SUN_RAD = (28 * Math.PI) / 180;
const SUN_MAX_RAD = (58 * Math.PI) / 180;
const MOON_MAX_RAD = (40 * Math.PI) / 180;
const LOW_SUN = new Color(0xff9a52);
const TWILIGHT_SKY = new Color(0xffa27a);
const SUNRISE_MIN = 5 * 60;
const SUNSET_MIN = 21 * 60;
const GRADE_STRENGTH = 0.55;
const ROUTE_ARC_SEGMENTS = 28;
const ROUTE_DASH_MS = 700;
/** Day moves play back at this many metres a second, within these bounds. */
const TRAIL_SPEED = 90;
const TRAIL_MIN_MS = 500;
const TRAIL_MAX_MS = 2500;
/** The UI accent (quarantine yellow), for things that are the player's to choose. */
/** Dash length along a wave's lane, in cells, and how fast the dashes march. */
const LANE_DASH = 6;
const LANE_STEP_MS = 160;
const THREAT_REFRESH_MS = 300;
const LANE_COLOUR = 0xff3b47;
/** Transport routes are drawn in steps this many cells long, each red if the dead are near it. */
const TRANSPORT_STEP = 4;
const TRANSPORT_THREAT_M = 25;
/** Below this zoom the borders between wards show even off the Wards layer. */
const WARD_LINES_BELOW_ZOOM = 1.1;
const ACCENT = 0xe8de34;
const SEND_TO_COLOUR = 0x4fd1c5;
const PATH_DANGER = 0xff9a2e;
/** Enough homes' walks to show the way an area's people will go, without a tangle. */
const SHELTER_PATH_SAMPLES = 8;
const FLING_MIN_PX_PER_MS = 0.25;
const FLING_STOP_PX_PER_MS = 0.02;
const FLING_DECAY_MS = 260;
const FOLLOW_EASE_MS = 160;
/** A free rotation that ends within this of a 45° step settles onto it. */
const SNAP_RAD = (8 * Math.PI) / 180;
const SUPPLY_OK = 0x7fd39a;
const SUPPLY_LOW = 0xf2c94c;
const SUPPLY_SHORT = 0xff4d4d;
const VISION_COLOUR = 0x8fd3ff;
const PICK_ROUTE_PX = 10;
/** One colour per resource, shared with the HTML icons. */
export const RESOURCE_COLOUR: Record<Resource, number> = { supplies: 0xc8a46e + 0x7fd47f + 0xff9f43, ammo: 0xf2c94c, medicine: 0xff5c7a };
const CONVOY_COLOUR = 0x8fd3ff;
const SUSPECT_COLOUR = 0xff5c7a;
const SEALED_COLOUR = 0x9aa0a6;
const DRAFT_REACH: Record<StructureKind, number> = {
  watchtower: WATCHTOWER.vision,
  gunNest: GUN_NEST.range,
  siren: SIREN_PREVIEW_M,
  depot: 6,
  testingTent: SUPPORT.testingTent.radius,
  fieldHospital: SUPPORT.fieldHospital.radius,
  foodPoint: 6,
  generator: SUPPORT.generator.vision,
  noiseTrap: SIREN_PREVIEW_M / 2,
  requisition: 6,
};
const DAY = { sun: 3.4, sunColour: new Color(0xfff1dc), sky: new Color(0xdfe8ff), groundLight: new Color(0x4a4232), hemi: 1.0 };
const NIGHT = { sun: 1.7, sunColour: new Color(0x9fb4e6), sky: new Color(0x5a6c9c), groundLight: new Color(0x1a1f2c), hemi: 1.35 };
const NO_SQUADS: ReadonlySet<Squad> = new Set();
const NO_VEHICLES: ReadonlySet<Vehicle> = new Set();

interface Turn {
  from: number;
  to: number;
  elapsed: number;
}

interface Flight {
  from: { x: number; y: number; zoom: number };
  to: { x: number; y: number; zoom: number };
  elapsed: number;
}

/**
 * Draws the world in 3D with three.js: an orthographic camera at the classic isometric angle (or
 * straight down), lit buildings and figures, a fog-of-war overlay on the ground, and HTML badges
 * and a 2D canvas on top for markers that must stay screen-sized.
 */
export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly rig = new CameraRig();
  private readonly world: World;
  private readonly ground: Ground;
  private readonly buildings: Buildings;
  private readonly trees: Trees;
  private readonly doors: Doors;
  private readonly agents: Agents;
  private readonly units: Units;
  private readonly fog: FogClouds;
  private readonly badges: Badges;
  private readonly overhead = new Sketch({ onTop: true, renderOrder: 1000 });
  private readonly screen: HTMLCanvasElement;
  /** A full-screen colour wash that warms dawn and dusk. */
  private readonly grade = document.createElement('div');
  /** A red pulse at the screen's edges while something critical is happening. */
  private readonly urgency = document.createElement('div');
  private readonly screenCtx: CanvasRenderingContext2D;
  private readonly sun = new DirectionalLight(0xffffff, DAY.sun);
  private readonly hemi = new HemisphereLight(DAY.sky, DAY.groundLight, DAY.hemi);
  private readonly hqAnchor: { x: number; y: number; z: number };
  private shadowReach = 0;
  private readonly trails = new WeakMap<Squad | Vehicle, { trail: number[]; start: number; length: number; ms: number }>();
  private threat = { homes: new Set<number>(), shelters: new Set<number>() };
  private threatAt = 0;
  private shelterPaths: { key: string; paths: { cells: number[]; danger: boolean }[] } | null = null;
  private flight: Flight | null = null;
  /**
   * Real time that only runs while the game does: map animations move at the same pace at any
   * game speed, and hold still when paused.
   */
  private animMs = 0;
  private turn: Turn | null = null;
  /** Pan velocity left over from a flick, in screen pixels per millisecond. */
  private momentum: { vx: number; vy: number } | null = null;
  /** Something the camera keeps centred on; returns null once it's gone. */
  private following: (() => { x: number; y: number } | null) | null = null;

  constructor(stage: HTMLElement, w: World) {
    this.world = w;
    this.gl = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFSoftShadowMap;
    this.canvas = this.gl.domElement;
    this.scene.background = new Color(WORLD.sky);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    this.sun.shadow.bias = -0.0015;
    this.sun.shadow.normalBias = 0.4;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 2400;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.ground = new Ground(this.scene, w);
    this.buildings = new Buildings(this.scene, w);
    this.trees = new Trees(this.scene, w);
    this.doors = new Doors(this.scene, w);
    this.agents = new Agents(this.scene);
    this.units = new Units(this.scene);
    this.fog = new FogClouds(this.scene, w);
    this.scene.add(this.overhead.mesh);

    this.screen = document.createElement('canvas');
    this.screen.className = 'screen-fx';
    this.screenCtx = this.screen.getContext('2d') as CanvasRenderingContext2D;
    this.badges = new Badges(w);
    this.grade.className = 'colour-grade';
    this.urgency.className = 'urgency';
    stage.append(this.canvas, this.grade, this.urgency, this.screen, this.badges.root);

    const hq = w.hqBuilding;
    const at = hq ? (hq.kind === 'home' ? w.homes[hq.id] : w.shelters[hq.id]) : w.hq;
    this.hqAnchor = { x: at.x, y: at.y, z: hq ? this.buildings.heightOf(hq.kind, hq.id) : 0 };

    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.fit();
  }

  /** Where clicks on incident pins, edge arrows and find markers go. */
  setIncidentHandlers(handlers: {
    onAlert: (a: Hotspot) => void;
    onFind: (f: Find) => void;
    onFocus: (x: number, y: number) => void;
    onPickBase: (ref: string) => void;
  }): void {
    this.badges.onPickBase = handlers.onPickBase;
    this.badges.onAlert = handlers.onAlert;
    this.badges.onFind = handlers.onFind;
    this.badges.onFocus = handlers.onFocus;
  }

  /** Where zombies that slipped out of view were last seen. */
  lastSeen(w: World): { x: number; y: number; count: number; age: number }[] {
    return this.agents.lastSeenSpots(w);
  }

  get zoom(): number {
    return this.rig.zoom;
  }

  get isometric(): boolean {
    return this.rig.iso;
  }

  setView(iso: boolean): void {
    this.rig.setIso(iso);
  }

  /** Carries on panning after a flick, slowing to a stop. */
  fling(vx: number, vy: number): void {
    this.momentum = Math.hypot(vx, vy) > FLING_MIN_PX_PER_MS ? { vx, vy } : null;
  }

  /** Keeps a moving thing centred until `unfollow` (or it disappears). */
  follow(target: (() => { x: number; y: number } | null) | null): void {
    this.following = target;
    if (target) this.momentum = null;
  }

  get isFollowing(): boolean {
    return this.following !== null;
  }

  /** Any hand on the camera stops what it was doing by itself. */
  stopMotion(): void {
    this.momentum = null;
    this.following = null;
    this.flight = null;
  }

  /** The camera's heading, for the compass: 0 is north up. */
  get heading(): number {
    return this.rig.angle;
  }

  /** Settles a free rotation onto the nearest 45° step when it ends close to one. */
  snapRotation(): void {
    const step = Math.PI / 4;
    const nearest = Math.round(this.rig.angle / step) * step;
    if (Math.abs(nearest - this.rig.angle) < SNAP_RAD) this.turn = { from: this.rig.angle, to: nearest, elapsed: 0 };
  }

  /** Turns back to north up, the short way round. */
  resetNorth(): void {
    const full = Math.PI * 2;
    const to = Math.round(this.rig.angle / full) * full;
    this.turn = { from: this.rig.angle, to, elapsed: 0 };
  }

  /** Turns the camera 45° per step, animated, around the centre of the screen. */
  rotate(step: number): void {
    const from = this.rig.angle;
    const to = (this.turn?.to ?? from) + (step * Math.PI) / 4;
    this.turn = { from, to, elapsed: 0 };
  }

  /** Tilts the camera continuously between 3D and straight down, e.g. while right-dragging. */
  tiltBy(radians: number): void {
    this.rig.tiltBy(radians);
    this.rig.update();
  }

  /** Turns the camera continuously, e.g. while right-dragging. */
  rotateBy(radians: number): void {
    this.turn = null;
    this.rig.angle += radians;
    this.rig.update();
  }

  frame(w: World, view: View, dtMs: number): void {
    const restore = this.playTrails(w, performance.now());
    this.draw(w, view, dtMs);
    restore();
  }

  /**
   * Units sent somewhere by day arrive at once in the sim; here they are shown driving or walking
   * the way they went, by standing in for their position while the frame is drawn.
   */
  private playTrails(w: World, now: number): () => void {
    const moved: { u: Squad | Vehicle; x: number; y: number }[] = [];
    for (const u of [...w.squads, ...w.vehicles]) {
      if (u.dead || !u.trail) continue;
      let play = this.trails.get(u);
      if (!play || play.trail !== u.trail) {
        let length = 0;
        for (let k = 2; k < u.trail.length; k += 2) length += Math.hypot(u.trail[k] - u.trail[k - 2], u.trail[k + 1] - u.trail[k - 1]);
        play = { trail: u.trail, start: now, length, ms: Math.min(TRAIL_MAX_MS, Math.max(TRAIL_MIN_MS, (length / TRAIL_SPEED) * 1000)) };
        this.trails.set(u, play);
      }
      const f = (now - play.start) / play.ms;
      if (f >= 1) continue;
      let left = (1 - (1 - f) * (1 - f)) * play.length;
      const t = play.trail;
      let k = 2;
      for (; k < t.length; k += 2) {
        const d = Math.hypot(t[k] - t[k - 2], t[k + 1] - t[k - 1]);
        if (left <= d) break;
        left -= d;
      }
      if (k >= t.length) continue;
      const d = Math.hypot(t[k] - t[k - 2], t[k + 1] - t[k - 1]) || 1;
      moved.push({ u, x: u.x, y: u.y });
      u.x = t[k - 2] + ((t[k] - t[k - 2]) * left) / d;
      u.y = t[k - 1] + ((t[k + 1] - t[k - 1]) * left) / d;
      if ('heading' in u) u.heading = Math.atan2(t[k + 1] - t[k - 1], t[k] - t[k - 2]);
    }
    return () => {
      for (const m of moved) {
        m.u.x = m.x;
        m.u.y = m.y;
      }
    };
  }

  private draw(w: World, view: View, dtMs: number): void {
    if (!view.paused) this.animMs += dtMs;
    this.advanceTurn(dtMs);
    this.advanceFlight(dtMs);
    this.advanceMomentum(dtMs);
    this.advanceFollow(dtMs);
    this.rig.advance(dtMs);
    this.rig.update();
    const now = performance.now();
    const zoom = this.zoom;
    const sel = view.selection;

    this.light(w);
    this.ground.sync(w, view.debug, now);
    const building = sel?.kind === 'shelter' ? { kind: 'shelter' as const, id: sel.shelter.id } : sel?.kind === 'home' ? { kind: 'home' as const, id: sel.home.id } : null;
    this.buildings.sync(w, now, building, this.threatened(w, now));
    this.trees.sync(w, now);
    this.doors.sync(w, now);
    this.agents.sync(w, zoom, this.animMs / 1000, this.rig.iso && settings.ghosts, sel?.kind === 'group' ? new Set(sel.squads) : NO_SQUADS);

    const marks = this.ground.marks.begin();
    const overhead = this.overhead.begin();
    this.drawAlerts(view.alerts, now);
    this.drawSelection(w, view, building);
    this.units.sync(w, marks, zoom, this.animMs, sel?.kind === 'group' ? new Set(sel.vehicles) : NO_VEHICLES);
    this.fog.sync(w);
    this.drawShots(w);
    this.drawRoutePreview(view, now);
    // Vision cones matter only at night; by day nothing moves, so they would only clutter the plan.
    if (w.phase === 'night') this.drawSight(w);
    this.drawDrafts(w, view.drafts);
    this.drawSendTo(w);
    if (sel?.kind === 'group' && sel.area) this.drawShelterPaths(w, sel.area);
    this.drawWards(w, view.layer === 'wards');
    if (view.layer !== 'supplies') this.drawTransport(w);
    if (sel?.kind === 'structure' && !sel.structure.dead) {
      const st = sel.structure;
      const reach = st.kind === 'gunNest' ? nestRange(st) : st.kind === 'watchtower' ? towerVision(st) : DRAFT_REACH[st.kind];
      this.ground.marks.ring(st.x, st.y, 4, 0.3, 3 / this.zoom, ACCENT, 0.95, 24);
      this.ground.marks.ring(st.x, st.y, reach, 0.3, 2 / this.zoom, ACCENT, 0.45, 64);
    }
    this.drawPlans(w);
    if (view.lassoArea) {
      this.overhead.poly(view.lassoArea, 0.3, ACCENT, 0.12);
    }
    if (view.layer === 'supplies') this.drawSupplies(w, sel?.kind === 'route' ? sel.route : null, now);
    if (view.layer === 'threat') this.drawThreat(w);
    if (view.layer === 'vision') this.drawVision(w);
    if (view.bases) this.drawBases(view.bases.list, view.bases.chosen, now);
    this.agents.drawFlow(overhead, this.animMs / 1000);
    this.agents.drawLastSeen(overhead, w, zoom);
    marks.end();
    overhead.end();

    this.gl.render(this.scene, this.rig.camera);
    this.badges.sync(
      w,
      (x, y, z) => this.rig.toScreen(x, y, z),
      (s) => this.buildings.heightOf('shelter', s.id),
      this.hqAnchor,
      { width: this.rig.width, height: this.rig.height },
      zoom,
      now,
      sel?.kind === 'shelter' ? sel.shelter : null,
    );
    this.drawScreen(view);
    const size = { width: this.rig.width, height: this.rig.height };
    const toScreen = (x: number, y: number, z: number) => this.rig.toScreen(x, y, z);
    this.badges.syncOrders(w, toScreen, size);
    this.badges.syncBases(view.bases?.list ?? null, view.bases?.chosen ?? '', toScreen, size);
    this.badges.syncIncidents(view.alerts, w.finds.filter((f) => f.discovered && !f.collected), (x, y, z) => this.rig.toScreen(x, y, z), { width: this.rig.width, height: this.rig.height }, settings.alertArrows);
    this.urgency.classList.toggle('on', view.alerts.some((a) => a.urgency >= CRITICAL && a.kind !== 'outbreak' && w.status === 'running'));
  }

  fit(): void {
    const size = this.world.map.size;
    this.rig.target = { x: size / 2, y: size / 2 };
    this.rig.zoom = 1;
    this.rig.update();
    const corners = [this.rig.toScreen(0, 0), this.rig.toScreen(size, 0), this.rig.toScreen(0, size), this.rig.toScreen(size, size)];
    const xs = corners.map((c) => c.x);
    const ys = corners.map((c) => c.y);
    const zoom = Math.min(this.rig.width / (Math.max(...xs) - Math.min(...xs)), this.rig.height / (Math.max(...ys) - Math.min(...ys))) * 0.92;
    this.focus(size / 2, size / 2, zoom);
    this.flight = null;
  }

  focus(x: number, y: number, zoom: number): void {
    this.rig.target = { x, y };
    this.rig.zoom = Math.min(MAX_ZOOM, Math.max(this.minZoom, zoom));
    this.rig.update();
  }

  flyTo(x: number, y: number, zoom = this.zoom): void {
    this.flight = { from: { ...this.rig.target, zoom: this.zoom }, to: { x, y, zoom: Math.min(MAX_ZOOM, zoom) }, elapsed: 0 };
  }

  screenToGround(px: number, py: number): { x: number; y: number } {
    return this.rig.toGround(px, py);
  }

  groundToScreen(x: number, y: number, z = 0): { x: number; y: number } {
    return this.rig.toScreen(x, y, z);
  }

  /** The alert ring under a screen point, if any. */
  alertAtScreen(px: number, py: number, alerts: Hotspot[]): Hotspot | undefined {
    let best: Hotspot | undefined;
    let bestD = PICK_ALERT_PX;
    for (const a of alerts) {
      const p = this.groundToScreen(a.x, a.y);
      const d = Math.hypot(p.x - px, p.y - py);
      if (d < bestD) {
        best = a;
        bestD = d;
      }
    }
    return best;
  }

  /** The discovered, uncollected find whose marker is under a screen point, if any. */
  findAtScreen(px: number, py: number): Find | undefined {
    return this.world.finds.find((f) => {
      if (!f.discovered || f.collected) return false;
      const p = this.groundToScreen(f.x, f.y, FIND_MARKER_Z);
      return Math.hypot(p.x - px, p.y - py) < PICK_FIND_PX;
    });
  }

  /** Picks by the building's whole drawn shape, walls included. */
  shelterAtScreen(px: number, py: number): Shelter | undefined {
    const id = this.buildings.pick(this.rig.ray(px, py), 'shelter', (i) => this.world.shelters[i].active);
    return id === undefined ? undefined : this.world.shelters[id];
  }

  homeAtScreen(px: number, py: number): Home | undefined {
    const id = this.buildings.pick(this.rig.ray(px, py), 'home', (i) => this.world.homes[i].active);
    return id === undefined ? undefined : this.world.homes[id];
  }

  pan(dx: number, dy: number): void {
    this.flight = null;
    const cx = this.rig.width / 2;
    const cy = this.rig.height / 2;
    const a = this.rig.toGround(cx, cy);
    const b = this.rig.toGround(cx - dx, cy - dy);
    this.rig.target = { x: this.rig.target.x + b.x - a.x, y: this.rig.target.y + b.y - a.y };
    this.rig.update();
  }

  zoomAt(px: number, py: number, factor: number): void {
    this.flight = null;
    const before = this.rig.toGround(px, py);
    this.rig.zoom = Math.min(MAX_ZOOM, Math.max(this.minZoom, this.zoom * factor));
    this.rig.update();
    const after = this.rig.toGround(px, py);
    this.rig.target = { x: this.rig.target.x + before.x - after.x, y: this.rig.target.y + before.y - after.y };
    this.rig.update();
  }

  previewLine(x0: number, y0: number, x1: number, y1: number, ok: boolean): void {
    this.ground.preview
      .begin()
      .line(
        [
          [x0, y0],
          [x1, y1],
        ],
        0.25,
        3,
        ok ? COLOR.barricadeTop : COLOR.barricadeWeak,
        0.7,
      )
      .end();
  }

  previewRadius(x: number, y: number, radius: number, color: number, ok = true): void {
    const c = ok ? color : COLOR.danger;
    this.ground.preview
      .begin()
      .disc(x, y, radius, 0.22, c, 0.1, 64)
      .ring(x, y, radius, 0.25, 2 / this.zoom, c, 0.8, 64)
      .end();
  }

  /** A route being drawn: the stops so far, joined, with the pointer as the next stop. */
  previewPath(points: Pt[], color: number): void {
    const b = this.ground.preview.begin();
    if (points.length > 1) b.line(points, 0.25, 2.5, color, 0.8);
    for (const [x, y] of points) b.disc(x, y, 2.5, 0.27, color, 0.9, 16);
    b.end();
  }

  clearPreview(): void {
    this.ground.preview.begin().end();
  }

  private get minZoom(): number {
    return (Math.min(this.rig.width, this.rig.height) / this.world.map.size) * 0.3;
  }

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.gl.setSize(width, height);
    const ratio = this.gl.getPixelRatio();
    this.screen.width = Math.round(width * ratio);
    this.screen.height = Math.round(height * ratio);
    this.screen.style.width = `${width}px`;
    this.screen.style.height = `${height}px`;
    this.screenCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.rig.resize(width, height);
  }

  /**
   * The sun crosses the sky with the clock (east at dawn, south at noon, west at dusk), low and
   * orange at the ends of the day so shadows stretch; the moon takes the same path overnight.
   * The light fades out near the horizon so the hand-over between them is invisible.
   */
  private light(w: World): void {
    const dark = w.dark;
    const sky = skyAt(minuteOfDay(w));
    this.sun.castShadow = settings.shadows;
    const fade = Math.min(1, Math.sin(sky.elevation) / Math.sin(HORIZON_FADE_RAD));
    const low = Math.min(1, sky.elevation / LOW_SUN_RAD);
    if (sky.moon) {
      this.sun.intensity = NIGHT.sun * fade;
      this.sun.color.copy(NIGHT.sunColour);
    } else {
      this.sun.intensity = DAY.sun * fade;
      this.sun.color.copy(LOW_SUN).lerp(DAY.sunColour, low);
    }
    const twilight = 4 * dark * (1 - dark);
    this.hemi.intensity = DAY.hemi + (NIGHT.hemi - DAY.hemi) * dark;
    this.hemi.color.copy(DAY.sky).lerp(NIGHT.sky, dark).lerp(TWILIGHT_SKY, twilight * 0.85);
    this.hemi.groundColor.copy(DAY.groundLight).lerp(NIGHT.groundLight, dark);
    this.ground.setLight(dark, twilight);
    this.grade.style.opacity = (twilight * GRADE_STRENGTH).toFixed(3);

    const { x, y } = this.rig.target;
    const ce = Math.cos(sky.elevation);
    this.sun.position.set(x + Math.cos(sky.azimuth) * ce * SUN_DISTANCE, Math.sin(sky.elevation) * SUN_DISTANCE, y + Math.sin(sky.azimuth) * ce * SUN_DISTANCE);
    this.sun.target.position.set(x, 0, y);
    this.sun.target.updateMatrixWorld();
    const reach = Math.min(SHADOW_MAX_M, Math.max(SHADOW_MIN_M, this.rig.reach * 0.8));
    if (Math.abs(reach - this.shadowReach) > this.shadowReach * 0.1) {
      this.shadowReach = reach;
      const cam = this.sun.shadow.camera;
      cam.left = -reach;
      cam.right = reach;
      cam.top = reach;
      cam.bottom = -reach;
      cam.updateProjectionMatrix();
    }
  }

  private drawAlerts(alerts: Hotspot[], now: number): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    const phase = (now % PULSE_MS) / PULSE_MS;
    // One soft ring marks the spot under each incident's pin.
    for (const a of alerts) {
      const color = ALERT_COLOR[a.kind];
      if (a.radius) {
        // An outbreak's area: solid where it was seen, dashed where it's only a report.
        const segments = 72;
        for (let i = 0; i < segments; i++) {
          if (!a.precise && i % 2) continue;
          const a0 = (i / segments) * Math.PI * 2;
          const a1 = ((i + 1) / segments) * Math.PI * 2;
          marks.segment(a.x + Math.cos(a0) * a.radius, a.y + Math.sin(a0) * a.radius, a.x + Math.cos(a1) * a.radius, a.y + Math.sin(a1) * a.radius, 0.3, 2.5 * px, color, 0.7);
        }
        if (!a.precise) marks.disc(a.x, a.y, a.radius, 0.28, color, 0.06, 48);
      }
      marks.ring(a.x, a.y, (PULSE_MIN_PX + PULSE_GROW_PX * phase) * px, 0.3, 2.5 * px, color, (1 - phase) * 0.7);
      marks.disc(a.x, a.y, 3 * px, 0.3, color, 0.9, 16);
    }
  }

  private drawSelection(w: World, view: View, building: { kind: 'home' | 'shelter'; id: number } | null): void {
    const px = 1 / this.zoom;
    const marks = this.ground.marks;
    const overhead = this.overhead;
    const sel = view.selection;
    if (sel?.kind === 'group') {
      if (sel.area) {
        // Filled on the ground, outlined on top so tall blocks don't hide the edge.
        overhead.poly(sel.area, 0.3, ACCENT, 0.1);
        overhead.line(sel.area, 0.2, 2 * px, 0xffffff, 0.85, true);
      }
      for (const s of sel.squads) {
        if (s.dead) continue;
        marks.ring(s.x, s.y, 14 * px, 0.2, 2.5 * px, 0xffffff);
        if (s.mission.kind === 'defend') {
          marks.ring(s.postX, s.postY, s.patrolRadius, 0.2, 2 * px, COLOR.squad, 0.5, 96);
        } else {
          const target = w.shelters[s.mission.shelterId];
          marks.segment(w.hq.x, w.hq.y, target.x, target.y, 0.2, 2 * px, COLOR.hq, 0.6);
        }
        if (s.path && s.pathIndex < s.path.length) {
          const route: Pt[] = [[s.x, s.y]];
          for (let k = s.pathIndex; k < s.path.length; k++) route.push([w.grid.centreX(s.path[k]), w.grid.centreY(s.path[k])]);
          marks.line(route, 0.2, 2 * px, 0xffffff, 0.5, false, false);
        }
      }
    }
    if (!building) return;
    const shape = this.buildings.footprint(building.kind, building.id);
    if (!shape) return;
    const { ring, height } = shape;
    overhead.line(ring, height + 0.05, 2.5 * px, 0xffffff, 0.9, true);
    overhead.line(ring, 0.05, 2 * px, 0xffffff, 0.6, true);
    // Corner posts: thin quads facing the camera, so the outline reads as a box.
    const right = this.rig.heading;
    const ox = Math.cos(right) * px;
    const oy = -Math.sin(right) * px;
    for (const [x, y] of ring) overhead.quad(x - ox, y - oy, 0, x + ox, y + oy, 0, x + ox, y + oy, height, x - ox, y - oy, height, 0xffffff, 0.6);
  }

  /** The order being aimed: an arc from the unit to the pointer, always moving to draw the eye. */
  private drawRoutePreview(view: View, now: number): void {
    const p = view.routePreview;
    if (!p) return;
    const px = 1 / this.zoom;
    const phase = (now % ROUTE_DASH_MS) / ROUTE_DASH_MS;
    const height = Math.min(40, Math.hypot(p.to.x - p.from.x, p.to.y - p.from.y) * 0.22);
    this.overhead.arc(p.from.x, p.from.y, p.to.x, p.to.y, height, 3 * px, 11 * px, 0xffffff, 0.95, ROUTE_ARC_SEGMENTS, phase);
  }

  /** Where squads and patrol cars are looking: a soft cone on the ground. */
  private drawSight(w: World): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    const night = 1 - NIGHT_RULES.visionLoss * w.dark;
    const cone = (u: Looker, radius: number, colour: number) => {
      const r = radius * w.mods.vision;
      const angle = lookDirection(w, u);
      marks.fan(u.x, u.y, angle, r * VISION.cone.range, VISION.cone.halfAngle, 0.18, colour, 0.08, 1.5 * px, 0.35);
      marks.ring(u.x, u.y, r * VISION.cone.near, 0.18, 1.2 * px, colour, 0.25, 32);
    };
    const nightVision = w.equipment.has('nightvision');
    for (const s of w.squads) if (!s.dead) cone(s, VISION.squad * (nightVision || s.elite ? 1 : night), COLOR.squad);
    for (const v of w.vehicles) if (!v.dead) cone(v, VEHICLES[v.kind].vision * (v.kind === 'car' ? Math.max(night, 0.75) : night), COLOR[v.kind]);
  }

  /** Areas sent to one particular shelter: a slow arc from the area to it. */
  /**
   * For a selected area sent to shelter: the way its people will walk, a sample of homes each,
   * orange where a walk crosses the route the dead will take.
   */
  private drawShelterPaths(w: World, area: Pt[]): void {
    const key = `${area[0][0]},${area[0][1]}:${w.directiveVersion}:${w.barricadeVersion}:${this.threatAt}`;
    if (this.shelterPaths?.key !== key) this.shelterPaths = { key, paths: shelterPaths(w, area, this.dangerCells(w)) };
    const px = 1 / this.zoom;
    for (const p of this.shelterPaths.paths) {
      const pts = p.cells.map((c): Pt => [w.grid.centreX(c), w.grid.centreY(c)]);
      this.overhead.line(pts, 0.3, Math.max(2, 5 * px), p.danger ? PATH_DANGER : SEND_TO_COLOUR, 0.9, false, false);
    }
  }

  /** Cells within a step of any route the dead are on or will take. */
  private dangerCells(w: World): Set<number> {
    const out = new Set<number>();
    const add = (route: readonly number[]) => {
      for (const c of route) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.add(c + dy * w.grid.w + dx);
    };
    for (const f of w.forecasts) if (f.kind === 'horde' && f.announced && !f.done) add(waveRoute(w, f));
    for (const z of w.zombies) if (!z.dead && z.march) add(z.march.slice(z.marchAt ?? 0));
    return out;
  }

  private drawSendTo(w: World): void {
    const px = 1 / this.zoom;
    const phase = (this.animMs % (ROUTE_DASH_MS * 2)) / (ROUTE_DASH_MS * 2);
    for (const o of w.areaOrders) {
      if (o.target < 0) continue;
      const cell = w.grid.cellAt(o.x, o.y);
      if (cell < 0 || w.directiveGrid[cell] === 0) continue;
      const s = w.shelters[o.target];
      this.overhead.arc(o.x, o.y, s.x, s.y, Math.min(30, Math.hypot(s.x - o.x, s.y - o.y) * 0.2), 2 * px, 8 * px, SEND_TO_COLOUR, 0.6, ROUTE_ARC_SEGMENTS, phase);
    }
  }

  private wardEdges: { x0: number; y0: number; x1: number; y1: number; a: number; b: number }[] | null = null;

  /**
   * Ward borders: your territory's edge in the accent colour, like a border on a strategy map;
   * the lines between other wards faint, and only on the Wards layer when zoomed in.
   */
  private drawWards(w: World, layer: boolean): void {
    if (!w.wardOf || w.wards.length === 0) return;
    this.wardEdges ??= wardEdges(w);
    const px = 1 / this.zoom;
    const marks = this.ground.marks;
    for (const e of this.wardEdges) {
      const a = w.wards[e.a].status !== 'unclaimed';
      const b = w.wards[e.b].status !== 'unclaimed';
      if (a !== b) marks.segment(e.x0, e.y0, e.x1, e.y1, 0.28, Math.max(1.2, 3 * px), ACCENT, 0.85);
      else if (layer || this.zoom < WARD_LINES_BELOW_ZOOM) marks.segment(e.x0, e.y0, e.x1, e.y1, 0.27, Math.max(0.6, 1.5 * px), 0xffffff, a ? 0.3 : 0.16);
    }
  }

  private drawPlans(w: World): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    // Orders queued with Shift: a line on from the current post through each one.
    const queued = (from: { x: number; y: number }, queue: { x: number; y: number }[], colour: number) => {
      if (queue.length === 0) return;
      const pts: Pt[] = [[from.x, from.y], ...queue.map((q): Pt => [q.x, q.y])];
      marks.line(pts, 0.24, 1.6 * px, colour, 0.7, false, false);
      for (const q of queue) marks.ring(q.x, q.y, 2.5, 0.25, 2 * px, colour, 0.9, 16);
    };
    for (const s of w.squads) if (!s.dead) queued({ x: s.postX, y: s.postY }, s.queue, COLOR.squad);
    for (const v of w.vehicles) if (!v.dead) queued(v.post ?? v, v.queue, COLOR[v.kind]);
    const phase = (this.animMs % (ROUTE_DASH_MS * 2)) / (ROUTE_DASH_MS * 2);
    for (const f of w.forecasts) {
      if (!f.announced || f.done) continue;
      if (f.kind === 'horde') {
        // Once the dead set off, the line goes: they are the route now.
        this.drawLane(w, waveRoute(w, f), px);
        continue;
      }
      const from = approachFrom(w, f);
      this.overhead.arc(from.x, from.y, f.x, f.y, 25, 3 * px, 12 * px, CONVOY_COLOUR, 0.8, ROUTE_ARC_SEGMENTS, phase);
      marks.ring(f.x, f.y, SETPIECES[f.kind].spreadM * 2, 0.3, 3 * px, CONVOY_COLOUR, 0.85, 48);
    }
    for (const h of w.homes) {
      if (!h.active || h.breached) continue;
      if (h.suspected && w.explored[h.cell]) marks.ring(h.x, h.y, 5, 0.3, 2.5 * px, SUSPECT_COLOUR, 0.9, 24);
      if (h.sealed) marks.ring(h.x, h.y, 4, 0.3, 2 * px, SEALED_COLOUR, 0.9, 4);
    }
  }

  /** A wave's route along the streets: a faint road with chevrons flowing towards where it is heading. */
  private drawLane(w: World, route: number[], px: number): void {
    const { grid } = w;
    // Only the part of a route on explored ground is known: it seems to come in from the fog.
    const known = (c: number) => w.knownCells.length === 0 || w.knownCells[c] === 1;
    const at = (f: number): Pt => {
      const k = Math.min(route.length - 1, Math.floor(f));
      const n = Math.min(route.length - 1, k + 1);
      const t = f - k;
      return [grid.centreX(route[k]) + (grid.centreX(route[n]) - grid.centreX(route[k])) * t, grid.centreY(route[k]) + (grid.centreY(route[n]) - grid.centreY(route[k])) * t];
    };
    for (let k = 0; k + 1 < route.length; k++) {
      if (!known(route[k]) || !known(route[k + 1])) continue;
      this.overhead.segment(grid.centreX(route[k]), grid.centreY(route[k]), grid.centreX(route[k + 1]), grid.centreY(route[k + 1]), 0.31, Math.max(1.5, 4 * px), LANE_COLOUR, 0.35);
    }
    const offset = ((performance.now() / LANE_STEP_MS) % LANE_DASH + LANE_DASH) % LANE_DASH;
    const wing = Math.max(3, 9 * px);
    for (let f = offset; f + 1 < route.length; f += LANE_DASH) {
      if (!known(route[Math.floor(f)])) continue;
      const [x, y] = at(f);
      const [nx, ny] = at(f + 1);
      const len = Math.hypot(nx - x, ny - y) || 1;
      const ux = (nx - x) / len;
      const uy = (ny - y) / len;
      const tipX = x + ux * wing * 0.6;
      const tipY = y + uy * wing * 0.6;
      this.overhead.segment(tipX, tipY, x - ux * wing * 0.5 - uy * wing * 0.7, y - uy * wing * 0.5 + ux * wing * 0.7, 0.32, Math.max(2, 5 * px), LANE_COLOUR, 0.95);
      this.overhead.segment(tipX, tipY, x - ux * wing * 0.5 + uy * wing * 0.7, y - uy * wing * 0.5 - ux * wing * 0.7, 0.32, Math.max(2, 5 * px), LANE_COLOUR, 0.95);
    }
    const end = route[route.length - 1];
    if (end !== undefined) this.ground.marks.ring(grid.centreX(end), grid.centreY(end), 9, 0.3, 4 * px, LANE_COLOUR, 0.95, 32);
  }

  /** The occupied buildings the dead will break into on their way, refreshed a few times a second. */
  private threatened(w: World, now: number): { homes: Set<number>; shelters: Set<number> } {
    if (now - this.threatAt < THREAT_REFRESH_MS) return this.threat;
    this.threatAt = now;
    const homes = new Set<number>();
    const shelters = new Set<number>();
    const add = (route: readonly number[]) => {
      const t = routeTargets(w, route);
      for (const h of t.homes) if (w.knownCells.length === 0 || w.knownCells[w.homes[h].cell]) homes.add(h);
      for (const s of t.shelters) shelters.add(s);
    };
    for (const f of w.forecasts) if (f.kind === 'horde' && f.announced && !f.done) add(waveRoute(w, f));
    const marches = new Map<number[], number>();
    for (const z of w.zombies) {
      if (z.dead || !z.march) continue;
      marches.set(z.march, Math.min(marches.get(z.march) ?? Infinity, z.marchAt ?? 0));
    }
    for (const [route, at] of marches) add(route.slice(at));
    this.threat = { homes, shelters };
    return this.threat;
  }

  /**
   * The Supplies layer: a ring on every building that holds stock, coloured by how well stocked it
   * is against what it wants; standing routes along their roads (red and straight when blocked);
   * lorries ringed, with a line to where each is heading.
   */
  private drawSupplies(w: World, selected: SupplyRoute | null, now: number): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    const pulse = 0.5 + 0.5 * Math.sin(now / 220);
    for (const n of nodes(w)) {
      let worst = 1;
      for (const r of RESOURCES) {
        const want = wantOf(w, n.ref, r);
        if (want > 0) worst = Math.min(worst, n.store[r] / want);
      }
      const colour = worst >= 0.75 ? SUPPLY_OK : worst >= 0.25 ? SUPPLY_LOW : SUPPLY_SHORT;
      // At the door, where lorries stop: a ring at the middle of a building would be hidden inside it.
      const x = n.cell >= 0 ? w.grid.centreX(n.cell) : n.x;
      const y = n.cell >= 0 ? w.grid.centreY(n.cell) : n.y;
      marks.disc(x, y, 5, 0.29, colour, 0.35, 24);
      marks.ring(x, y, 6 + (worst < 0.25 ? pulse * 2 : 0), 0.3, 3 * px, colour, 0.95, 32);
    }
    for (const r of w.routes) {
      const picked = selected?.id === r.id;
      const colour = RESOURCE_COLOUR[r.resource];
      if (r.path && r.path.length > 1) {
        const from = nodeByRef(w, r.from);
        const pts: Pt[] = [...(from ? [[from.x, from.y] as Pt] : []), ...r.path.map((c): Pt => [w.grid.centreX(c), w.grid.centreY(c)])];
        marks.line(pts, 0.26, (picked ? 4 : 2.5) * px, colour, picked ? 1 : 0.75, false, true);
      } else {
        const a = nodeByRef(w, r.from);
        const b = nodeByRef(w, r.to);
        if (a && b) marks.segment(a.x, a.y, b.x, b.y, 0.26, 2 * px, SUPPLY_SHORT, 0.4 + 0.4 * pulse);
      }
    }
    for (const v of w.vehicles) {
      if (v.dead || v.kind !== 'lorry') continue;
      marks.ring(v.x, v.y, 4, 0.3, 2 * px, COLOR.lorry, 0.95, 20);
      const j = v.job;
      const to = j && nodeByRef(w, j.stage === 'collect' ? j.from : j.to);
      if (j && to) marks.segment(v.x, v.y, to.x, to.y, 0.27, 1.2 * px, RESOURCE_COLOUR[j.resource], 0.5);
    }
  }

  /**
   * Transport routes between districts, always shown: the road a lorry takes, in its cargo's
   * colour, and red along any stretch with the dead seen close by, where a lorry would be lost.
   */
  private drawTransport(w: World): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    for (const r of w.routes) {
      if (!r.path || r.path.length < 2) continue;
      const colour = RESOURCE_COLOUR[r.resource];
      for (let k = 0; k + TRANSPORT_STEP < r.path.length; k += TRANSPORT_STEP) {
        const a = r.path[k];
        const b = r.path[k + TRANSPORT_STEP];
        const ax = w.grid.centreX(a);
        const ay = w.grid.centreY(a);
        const threatened = !!w.zombieHash.nearest(ax, ay, TRANSPORT_THREAT_M, (z) => !z.dead && z.visible);
        marks.segment(ax, ay, w.grid.centreX(b), w.grid.centreY(b), 0.26, (threatened ? 4 : 2.5) * px, threatened ? LANE_COLOUR : colour, threatened ? 0.95 : 0.6);
      }
    }
  }

  /** The Threat layer: known hordes as red discs sized by numbers, and outbreak sites. */
  private drawThreat(w: World): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    for (const c of zombieClusters(w, true)) marks.disc(c.x, c.y, 10 + Math.sqrt(c.count) * 8, 0.2, SUPPLY_SHORT, 0.18 + Math.min(0.3, c.count / 60), 32);
    for (const s of this.agents.lastSeenSpots(w)) marks.disc(s.x, s.y, 8 + Math.sqrt(s.count) * 6, 0.2, SUPPLY_LOW, 0.12, 24);
    for (const o of w.outbreaks) if (!o.contained) marks.ring(o.x, o.y, o.radius, 0.22, 2.5 * px, SUPPLY_SHORT, 0.7, 48);
  }

  /** The Vision layer: how far every fixed lookout sees. */
  private drawVision(w: World): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    for (const s of w.structures) {
      if (s.dead) continue;
      if (s.kind === 'watchtower') marks.ring(s.x, s.y, WATCHTOWER.vision * w.mods.vision, 0.2, 2 * px, VISION_COLOUR, 0.7, 64);
      if (s.kind === 'generator') marks.ring(s.x, s.y, SUPPORT.generator.vision, 0.2, 2 * px, 0xffe27a, 0.7, 48);
    }
    for (const sh of w.shelters) if (sh.floodlights && !sh.overrun) marks.ring(sh.x, sh.y, VISION.floodlit ?? 40, 0.2, 2 * px, 0xffe27a, 0.5, 40);
  }

  /** The standing route nearest a screen point, within a few pixels of its road. */
  routeAtScreen(px: number, py: number, w: World): SupplyRoute | undefined {
    let best: SupplyRoute | undefined;
    let bestD = PICK_ROUTE_PX;
    for (const r of w.routes) {
      for (const c of r.path ?? []) {
        const p = this.rig.toScreen(w.grid.centreX(c), w.grid.centreY(c));
        const d = Math.hypot(p.x - px, p.y - py);
        if (d < bestD) {
          bestD = d;
          best = r;
        }
      }
    }
    return best;
  }

  /** Every base as a ring on the ground; the chosen one pulses in the accent colour. */
  private drawBases(list: readonly Base[], chosen: string, now: number): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    const pulse = 0.5 + 0.5 * Math.sin(now / 250);
    for (const b of list) {
      const picked = b.ref === chosen;
      marks.ring(b.x, b.y, 9 + (picked ? pulse * 3 : 0), 0.3, (picked ? 3 : 2) * px, picked ? ACCENT : 0xffffff, picked ? 0.95 : 0.55, 40);
      marks.disc(b.x, b.y, 2.5, 0.3, picked ? ACCENT : 0xffffff, picked ? 0.9 : 0.5, 16);
    }
  }

  /** Unconfirmed placements: outlined in white over the colour of what they'll become. */
  private drawDrafts(w: World, drafts: readonly Draft[]): void {
    const marks = this.ground.marks;
    const px = 1 / this.zoom;
    for (const d of drafts) {
      if (d.kind === 'barricade') {
        const line: Pt[] = [
          [d.x0, d.y0],
          [d.x1, d.y1],
        ];
        marks.line(line, 0.22, 3.2, COLOR.barricadeTop, 0.5);
        marks.line(line, 0.24, 2 * px, 0xffffff, 0.9, false, false);
        continue;
      }
      if (d.kind === 'vehicle') {
        const from = baseFor(w, d.from, d.x, d.y);
        this.overhead.arc(from.x, from.y, d.x, d.y, Math.min(40, Math.hypot(d.x - from.x, d.y - from.y) * 0.22), 2 * px, 9 * px, COLOR[d.vehicle], 0.75, ROUTE_ARC_SEGMENTS, 0);
        marks.disc(d.x, d.y, 3, 0.22, COLOR[d.vehicle], 0.8, 20);
        marks.ring(d.x, d.y, 3, 0.24, 2 * px, 0xffffff, 0.95, 20);
        continue;
      }
      const squad = d.tool === 'squad' || d.tool === 'militia' || d.tool === 'sniper' || d.tool === 'k9';
      const colour = squad ? COLOR.squad : STRUCTURE_COLOR[d.tool as StructureKind];
      const reach = squad ? SQUAD.leash : DRAFT_REACH[d.tool as StructureKind];
      marks.disc(d.x, d.y, 2.5, 0.22, colour, 0.8, 20);
      marks.ring(d.x, d.y, 2.5, 0.24, 2 * px, 0xffffff, 0.95, 20);
      marks.ring(d.x, d.y, reach, 0.2, 2 * px, colour, 0.5, 64);
    }
  }

  private drawShots(w: World): void {
    const width = Math.max(0.3, 1 / this.zoom);
    for (const shot of w.shots) {
      this.overhead.segment(shot.x0, shot.y0, shot.x1, shot.y1, 1.2, width, shot.hit ? 0xfff1a8 : 0x9aa0a6, 1 - shot.age / 0.12);
    }
  }

  /** Screen-space overlays: the lasso being drawn. */
  private drawScreen(view: View): void {
    const ctx = this.screenCtx;
    const { width, height } = this.rig;
    ctx.clearRect(0, 0, width, height);
    const lasso = view.lasso;
    if (lasso && lasso.length > 1) {
      ctx.beginPath();
      ctx.moveTo(lasso[0].x, lasso[0].y);
      for (const p of lasso.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.stroke();
      // The circle grows from where the drag began: mark its centre.
      const cx = lasso.reduce((t, p) => t + p.x, 0) / lasso.length;
      const cy = lasso.reduce((t, p) => t + p.y, 0) / lasso.length;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fill();
    }
  }

  private advanceTurn(dtMs: number): void {
    const t = this.turn;
    if (!t) return;
    t.elapsed += dtMs;
    const k = Math.min(1, t.elapsed / ROTATE_MS);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    this.rig.angle = t.from + (t.to - t.from) * e;
    if (k >= 1) this.turn = null;
  }

  private advanceMomentum(dtMs: number): void {
    const m = this.momentum;
    if (!m) return;
    const step = Math.min(dtMs, 50);
    this.pan(m.vx * step, m.vy * step);
    const decay = Math.exp(-step / FLING_DECAY_MS);
    m.vx *= decay;
    m.vy *= decay;
    if (Math.hypot(m.vx, m.vy) < FLING_STOP_PX_PER_MS) this.momentum = null;
  }

  private advanceFollow(dtMs: number): void {
    if (!this.following || this.flight) return;
    const at = this.following();
    if (!at) {
      this.following = null;
      return;
    }
    const k = 1 - Math.exp(-Math.min(dtMs, 50) / FOLLOW_EASE_MS);
    const t = this.rig.target;
    this.rig.target = { x: t.x + (at.x - t.x) * k, y: t.y + (at.y - t.y) * k };
  }

  private advanceFlight(dtMs: number): void {
    const f = this.flight;
    if (!f) return;
    f.elapsed += dtMs;
    const t = Math.min(1, f.elapsed / FLIGHT_MS);
    const e = 1 - (1 - t) ** 3;
    const lerp = (a: number, b: number) => a + (b - a) * e;
    this.rig.target = { x: lerp(f.from.x, f.to.x), y: lerp(f.from.y, f.to.y) };
    this.rig.zoom = lerp(f.from.zoom, f.to.zoom);
    if (t >= 1) this.flight = null;
  }
}

/** Where the sun (or, overnight, the moon) is: azimuth on the ground (0 = east, π/2 = south) and elevation. */
function skyAt(minute: number): { azimuth: number; elevation: number; moon: boolean } {
  const day = minute >= SUNRISE_MIN && minute < SUNSET_MIN;
  const phase = day ? (minute - SUNRISE_MIN) / (SUNSET_MIN - SUNRISE_MIN) : ((minute - SUNSET_MIN + 1440) % 1440) / (1440 - (SUNSET_MIN - SUNRISE_MIN));
  return {
    azimuth: Math.PI * phase,
    elevation: Math.max(0.01, Math.sin(Math.PI * phase) * (day ? SUN_MAX_RAD : MOON_MAX_RAD)),
    moon: !day,
  };
}

/** Every boundary between two wards, merged into straight runs along the grid. */
function wardEdges(w: World): { x0: number; y0: number; x1: number; y1: number; a: number; b: number }[] {
  const { grid } = w;
  const of = w.wardOf as Int16Array;
  const out: { x0: number; y0: number; x1: number; y1: number; a: number; b: number }[] = [];
  const size = grid.centreX(1) - grid.centreX(0);
  // Vertical edges between columns x and x + 1, merged down each column.
  for (let x = 0; x + 1 < grid.w; x++) {
    let run: { y0: number; a: number; b: number } | null = null;
    for (let y = 0; y <= grid.h; y++) {
      const a = y < grid.h ? of[y * grid.w + x] : -1;
      const b = y < grid.h ? of[y * grid.w + x + 1] : -1;
      const edge = a >= 0 && b >= 0 && a !== b;
      if (run && (!edge || run.a !== a || run.b !== b)) {
        out.push({ x0: (x + 1) * size, y0: run.y0 * size, x1: (x + 1) * size, y1: y * size, a: run.a, b: run.b });
        run = null;
      }
      if (edge && !run) run = { y0: y, a, b };
    }
  }
  for (let y = 0; y + 1 < grid.h; y++) {
    let run: { x0: number; a: number; b: number } | null = null;
    for (let x = 0; x <= grid.w; x++) {
      const a = x < grid.w ? of[y * grid.w + x] : -1;
      const b = x < grid.w ? of[(y + 1) * grid.w + x] : -1;
      const edge = a >= 0 && b >= 0 && a !== b;
      if (run && (!edge || run.a !== a || run.b !== b)) {
        out.push({ x0: run.x0 * size, y0: (y + 1) * size, x1: x * size, y1: (y + 1) * size, a: run.a, b: run.b });
        run = null;
      }
      if (edge && !run) run = { x0: x, a, b };
    }
  }
  return out;
}

/** The walks from a sample of an area's homes under a shelter order to the shelter each will use. */
function shelterPaths(w: World, area: Pt[], danger: Set<number>): { cells: number[]; danger: boolean }[] {
  const homes = w.homes.filter((h) => h.active && !h.breached && h.doors.length > 0 && pointInPolygon(h.x, h.y, area) && directiveAtCell(w, h.cell) === 'shelter');
  if (homes.length === 0) return [];
  const step = Math.max(1, Math.floor(homes.length / SHELTER_PATH_SAMPLES));
  const out: { cells: number[]; danger: boolean }[] = [];
  for (let k = 0; k < homes.length && out.length < SHELTER_PATH_SAMPLES; k += step) {
    const h = homes[k];
    const target = h.targetShelter >= 0 ? w.shelters[h.targetShelter] : nearestAccepting(w, h);
    if (!target || target.doors.length === 0) continue;
    const path = findPath(w.grid, h.doors[0], target.doors[0]);
    if (!path || path.length < 2) continue;
    const cells = [h.doors[0], ...path];
    out.push({ cells, danger: cells.some((c) => danger.has(c)) });
  }
  return out;
}

function nearestAccepting(w: World, at: { x: number; y: number }): Shelter | undefined {
  let best: Shelter | undefined;
  let bestD = Infinity;
  for (const s of w.shelters) {
    if (!s.active || s.overrun || !s.accepting) continue;
    const d = Math.hypot(s.x - at.x, s.y - at.y);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}
