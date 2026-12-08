import { isKnownCase } from '../game/features/city/queries.ts';
import { Color, DirectionalLight, HemisphereLight, LinearSRGBColorSpace, PCFSoftShadowMap, Scene, WebGLRenderer } from 'three';
import { elapsedMinutes, START_MINUTE } from '../game/core/clock.ts';
import type { World } from '../game/core/world.ts';
import { isCured } from '../game/features/cure/queries.ts';
import { reported } from '../game/features/infection/queries.ts';
import { isSealed, measuresOf } from '../game/features/measures/queries.ts';
import { MEASURES } from '../game/features/measures/config.ts';
import { DistrictNames, type NameSign } from './names.ts';
import { Agents, CLOSE_ZOOM } from './agents.ts';
import { SwarmGlow } from './swarm.ts';
import { LabMarkers } from './labs.ts';
import { addStops } from './stops.ts';
import { Bubbles } from './bubbles.ts';
import { Barricades } from './barricades.ts';
import { Buildings, type Kind } from './buildings.ts';
import { CameraRig, ISO_ELEVATION } from './camera.ts';
import { Ground, type Rgba } from './ground.ts';
import { COLOR } from './palette.ts';
import { fogEdges } from './edgefog.ts';
import { linesInto } from '../game/features/transport/queries.ts';
import type { Pt } from '../map/types.ts';
import type { Point } from '../game/core/types.ts';
import type { Scientist } from '../game/features/scientists/types.ts';
import type { Squad } from '../game/features/squads/types.ts';
import { TESTING } from '../game/features/testing/config.ts';
import { NOISE } from '../game/features/noise/config.ts';
import { Sketch } from './sketch.ts';
import { Trees } from './trees.ts';

/** What the UI wants drawn this frame on top of the world. */
export interface View {
  district: number | null;
  squads: ReadonlySet<number>;
  /** An order is waiting for a district: every border shows, to pick from. */
  picking?: boolean;
  paused: boolean;
  hospital: number | null;
  home: number | null;
  line: number | null;
  scientist: number | null;
  /** The district an armed order is aimed at. */
  aim: number | null;
  /** Where an armed siren would sound. */
  spot: Point | null;
}

/** How far in from the map's edge the haze reaches. */
const EDGE_FOG_M = 220;
/** How much a tab's lens takes off the city's light. */
const LENS_DIM = 0.6;
/** Each frame the sun closes this share of the gap to the clock; a gap this big (a replay, a jump) it skips. */
const SUN_EASE = 0.15;
const SUN_SNAP_MIN = 30;
/** Ways in from outside, drawn for the selected district: railways and underground stations, and buses. */
const ROUTE_COLOUR = { train: 0xc9b8ff, bus: 0xff8a52 };
/** The mist the city fades into at its edges, and the sky beyond it. */
const HAZE_DAY = new Color(0x9aa39c);
const HAZE_NIGHT = new Color(0x40474c);
const FLIGHT_MS = 450;
const ROTATE_MS = 320;
const MAX_ZOOM = 40;
const MAX_PIXEL_RATIO = 2;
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
const FLING_MIN_PX_PER_MS = 0.25;
const FLING_STOP_PX_PER_MS = 0.02;
const FLING_DECAY_MS = 260;
const FOLLOW_EASE_MS = 160;
/** A free rotation that ends within this of a 45° step settles onto it. */
const SNAP_RAD = (8 * Math.PI) / 180;
const DAY = { sun: 3.4, sunColour: new Color(0xfff1dc), sky: new Color(0xdfe8ff), groundLight: new Color(0x4a4232), hemi: 1.0 };
const NIGHT = { sun: 1.7, sunColour: new Color(0x9fb4e6), sky: new Color(0x5a6c9c), groundLight: new Color(0x1a1f2c), hemi: 1.35 };
/** How much of the night's darkness the scene shows: night is a tint, not a blindfold. */
const NIGHT_SHADE = 0.35;
const PAINT_MS = 300;
/** The swarm haze is full strength zoomed out below this zoom, and fades to this up close. */
const SWARM_FULL_BELOW = 1.5;
const SWARM_MIN = 0.35;
/** Break-ins stay marked on the map this long; only the latest events are looked through. */
const BREACH_SHOW_S = 12;
const BREACH_SCAN = 120;
/** A district's wash: reported infection in red, up to this alpha; a cured one in green. */
const HEAT_ALPHA = 150;
const CURED_ALPHA = 60;
/** A district's reported cases as a share of its people, read as fully red at this share. */
const HEAT_FULL = 0.3;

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
 * Draws the world in 3D with three.js: an orthographic camera at the isometric angle (or straight
 * down), lit buildings and figures, each district washed in the colour of what is known about it,
 * and its borders, red where a quarantine holds.
 */
export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly rig = new CameraRig();
  private readonly world: World;
  private readonly ground: Ground;
  private readonly buildings: Buildings;
  private readonly agents: Agents;
  private readonly names: DistrictNames;
  /** The district under the mouse: its sign shows in full. */
  hovered: number | null = null;
  private readonly swarm: SwarmGlow;
  private readonly labs: LabMarkers;
  private readonly bubbles: Bubbles;
  private readonly barricades: Barricades;
  private readonly overhead = new Sketch({ onTop: true, renderOrder: 1000 });
  private readonly sun = new DirectionalLight(0xffffff, DAY.sun);
  private readonly hemi = new HemisphereLight(DAY.sky, DAY.groundLight, DAY.hemi);
  private shadowReach = 0;
  private flight: Flight | null = null;
  private turn: Turn | null = null;
  private momentum: { vx: number; vy: number } | null = null;
  private following: (() => { x: number; y: number } | null) | null = null;
  /** Real time that only runs while the game does, for animation. */
  private animMs = 0;
  private readonly haze = HAZE_DAY.clone();
  /** The minute the sun is drawn at, eased towards the clock; -1 until first lit. */
  private sunMinute = -1;
  private paintedAt = -Infinity;
  /** The district the overlay was last washed with, so picking one repaints it at once. */
  private paintedSelected: number | null = null;
  private bordersKey = '';

  constructor(stage: HTMLElement, w: World) {
    this.world = w;
    this.gl = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFSoftShadowMap;
    this.canvas = this.gl.domElement;
    this.scene.background = this.haze;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
    this.sun.shadow.bias = -0.0015;
    this.sun.shadow.normalBias = 0.4;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 2400;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.ground = new Ground(this.scene, w);
    this.buildings = new Buildings(this.scene, w);
    new Trees(this.scene, w.map);
    this.agents = new Agents(this.scene);
    this.names = new DistrictNames(this.scene, w);
    this.swarm = new SwarmGlow(this.scene, w);
    this.labs = new LabMarkers(this.scene, w);
    this.bubbles = new Bubbles(this.scene);
    this.barricades = new Barricades(this.scene, w);
    addStops(this.scene, w);
    this.scene.add(this.overhead.mesh);
    fogEdges(this.scene, w.map.size, this.haze, EDGE_FOG_M);
    stage.append(this.canvas);
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this.fit();
    // Every material's shaders built now, while the city loads: otherwise the first zombie,
    // vehicle or marker to appear stalls that frame for a fifth of a second.
    this.gl.compile(this.scene, this.rig.camera);
  }

  /**
   * A tab's view of the map while its menu is open: the city dims, and what the tab is about
   * stands out. Cure: the hospitals and every scientist's rounds. Army: every squad and where it
   * is going. Virus: the outbreak, every case known or suspected and every one of the dead.
   */
  lens: 'cure' | 'army' | 'virus' | null = null;
  /** How far the city has dimmed for a lens, eased in and out. */
  private lensDim = 0;

  frame(w: World, view: View, dtMs: number): void {
    if (!view.paused) this.animMs += dtMs;
    this.advanceTurn(dtMs);
    this.advanceFlight(dtMs);
    this.advanceMomentum(dtMs);
    this.advanceFollow(dtMs);
    this.rig.advance(dtMs);
    this.rig.update();
    const now = performance.now();
    this.light(w);
    if (now - this.paintedAt > PAINT_MS || this.paintedSelected !== view.district) {
      this.paintedAt = now;
      this.paintedSelected = view.district;
      this.ground.paintDistricts(w, (id) => this.wash(w, id), view.district);
    }
    this.drawBorders(w, view.district, view.aim, view.picking ?? false);
    this.names.layout(this.zoom, this.hovered, (x, y) => this.groundToScreen(x, y));
    this.labs.sync(w, this.zoom, view.hospital);
    this.bubbles.sync(w, this.zoom);
    const picked = view.hospital !== null ? { kind: 'shelter' as const, id: view.hospital } : view.home !== null ? { kind: 'home' as const, id: view.home } : null;
    this.buildings.sync(w, now, picked);
    this.agents.sync(w, this.zoom, this.animMs / 1000);
    this.barricades.sync(w);
    this.swarm.sync(w, now, Math.min(1, Math.max(SWARM_MIN, SWARM_FULL_BELOW / this.zoom)));
    const marks = this.ground.marks.begin();
    const overhead = this.overhead.begin();
    const px = 1 / this.zoom;
    marks.ring(w.city.hq.x, w.city.hq.y, 8, 0.3, 3 * px, COLOR.hq, 0.9, 32);
    for (const s of w.squads.list) {
      if (s.dead) continue;
      // On its way: the road it is taking, and where it is going.
      const flying = s.team === 'heli' && s.parked === null;
      if (s.transit && (s.route || s.path || flying)) {
        const pts: [number, number][] = [[s.x, s.y]];
        if (flying) {
          const to = s.hunt !== null ? w.city.districts[s.hunt] : s.post;
          pts.push([to.x, to.y]);
        } else if (s.route) for (let k = s.at; k < s.route.length; k++) pts.push([s.route[k].x, s.route[k].y]);
        // Every other cell, counted from the path's start, so the line holds still as the squad moves.
        else if (s.path) {
          for (let k = s.pathAt + (s.pathAt % 2); k < s.path.length; k += 2) pts.push([w.grid.centreX(s.path[k]), w.grid.centreY(s.path[k])]);
          const last = s.path[s.path.length - 1];
          pts.push([w.grid.centreX(last), w.grid.centreY(last)]);
        }
        const end = pts[pts.length - 1];
        overhead.line(pts, 0.4, Math.max(1.5, 3 * px), COLOR.squad, 0.75, false, false);
        marks.ring(end[0], end[1], 7, 0.3, 3 * px, COLOR.squad, 0.9, 24);
      }
      if (view.squads.has(s.id)) {
        this.drawSquadWay(w, s, overhead, marks, px);
        marks.ring(s.x, s.y, 5, 0.3, 2.5 * px, COLOR.selection, 0.95, 24);
        if (s.hunt === null) marks.segment(s.x, s.y, s.post.x, s.post.y, 0.28, 1.5 * px, COLOR.squad, 0.6);
      }
    }
    this.agents.drawStains(marks, this.animMs / 1000);
    if (view.district !== null) this.drawRoutes(w, view.district, marks, px);
    if (view.line !== null) this.drawLine(w, view.line, marks, overhead, px);
    if (view.home !== null) this.drawComing(w, view.home, overhead, marks, px);
    for (const s of w.scientists.list) {
      if (s.dead) continue;
      if (s.id === view.scientist || (view.hospital !== null && s.lab === view.hospital)) this.drawScientistWay(w, s, s.id === view.scientist, overhead, marks, px);
    }
    this.drawLens(w, view, overhead, marks, px, now);
    // Something come up under a curfew or quarantine: a pulsing ring where it is, until it is answered.
    for (const i of w.measures.incidents) {
      const pulse = 0.5 + 0.5 * Math.sin(now / 180);
      marks.ring(i.x, i.y, 20 + 8 * pulse, 0.3, Math.max(2, 4 * px), COLOR.curfew, 0.6 + 0.4 * pulse, 32);
    }
    // A positive test: a green ring spreading from the home, fading as it goes.
    for (const p of w.testing.positivesAt) {
      const age = (w.t - p.t) / TESTING.markSeconds;
      marks.ring(p.x, p.y, 6 + 18 * age, 0.3, Math.max(1.5, 3 * px), COLOR.sick, 0.9 * (1 - age));
    }
    this.drawBreaches(w, now, px);
    this.drawTools(w, view, now, px);
    this.drawNoise(w, view, now, px);
    for (const shot of w.squads.shots) overhead.segment(shot.x0, shot.y0, shot.x1, shot.y1, 1.4, Math.max(0.6, 1.5 * px), 0xfff2b0, 0.9);
    marks.end();
    overhead.end();
    this.gl.render(this.scene, this.rig.camera);
  }

  /** A pulsing ring at each recent break-in, so where the dead are getting in reads at a glance. */
  private drawBreaches(w: World, now: number, px: number): void {
    const entries = w.events.entries;
    for (let i = entries.length - 1; i >= 0 && i >= entries.length - BREACH_SCAN; i--) {
      const e = entries[i];
      if (e.kind !== 'breach' || e.x === undefined || e.y === undefined) continue;
      const age = w.t - e.t;
      if (age > BREACH_SHOW_S) continue;
      const fade = 1 - age / BREACH_SHOW_S;
      const pulse = (now / 700) % 1;
      this.ground.marks.ring(e.x, e.y, 6 + 10 * pulse, 0.32, 3 * px, COLOR.danger, 0.9 * fade * (1 - pulse), 32);
      this.ground.marks.ring(e.x, e.y, 5, 0.32, 2.5 * px, COLOR.danger, 0.8 * fade, 24);
    }
  }

  /** Strikes about to land: a red disc with a ring closing in as the moment comes. */
  private drawTools(w: World, _view: View, now: number, px: number): void {
    const marks = this.ground.marks;
    const pulse = 0.5 + 0.5 * Math.sin(now / 120);
    const r = MEASURES.strike.radius;
    for (const s of w.measures.strikes) {
      const left = Math.max(0, s.at - w.t) / MEASURES.strike.delay;
      marks.disc(s.x, s.y, r, 0.29, COLOR.danger, 0.12 + 0.2 * pulse, 40);
      marks.ring(s.x, s.y, r * (0.3 + 0.7 * left), 0.3, 3 * px, COLOR.danger, 0.95, 40);
    }
  }

  /**
   * Noise as sound waves: rings spreading out to the edge of earshot, where a faint circle shows how
   * far it carries. It fades out as it dies away. An armed siren shows its reach under the cursor.
   */
  private drawNoise(w: World, view: View, now: number, px: number): void {
    const marks = this.ground.marks;
    const wave = Math.max(2, 4 * px);
    const edge = Math.max(1.5, 2.5 * px);
    for (const n of w.noise.list) {
      const life = Math.min(1, (n.until - w.t) / 2, (w.t - n.from) / 0.3 + 0.2);
      const period = n.kind === 'gunfire' ? 700 : n.kind === 'blast' ? 1400 : 1100;
      marks.disc(n.x, n.y, n.radius, 0.285, COLOR.noise, 0.12 * life, 56);
      marks.ring(n.x, n.y, n.radius, 0.29, edge, COLOR.noise, 0.9 * life, 56);
      for (let k = 0; k < 3; k++) {
        const f = (now / period + k / 3) % 1;
        marks.ring(n.x, n.y, Math.max(2, n.radius * f), 0.3, wave, COLOR.noise, life * (1 - f * 0.7), 48);
      }
      if (n.kind === 'siren') {
        marks.disc(n.x, n.y, Math.max(3, 7 * px), 0.31, 0xffffff, 1, 16);
        marks.ring(n.x, n.y, Math.max(5, 11 * px), 0.31, wave, COLOR.noise, 1, 20);
      }
    }
    if (view.spot) {
      const r = NOISE.kinds.siren.radius;
      marks.disc(view.spot.x, view.spot.y, r, 0.285, COLOR.noise, 0.15, 56);
      marks.ring(view.spot.x, view.spot.y, r, 0.29, wave, COLOR.noise, 0.95, 56);
      marks.disc(view.spot.x, view.spot.y, Math.max(3, 7 * px), 0.31, 0xffffff, 1, 16);
    }
  }

  /** District signs, from what the UI wants each to say. */
  syncNames(signs: NameSign[]): void {
    this.names.sync(signs);
  }

  /** The hospital whose marker is under a screen point, if any. */
  labAt(px: number, py: number): number | undefined {
    return this.labs.pick(this.rig.ray(px, py));
  }

  /** The district whose sign is under a screen point, if any. */
  nameAt(px: number, py: number): number | undefined {
    return this.names.pick(this.rig.ray(px, py));
  }

  /** The district under a screen point, read off the ground itself; undefined where no district covers it. */
  districtAt(px: number, py: number): number | undefined {
    const g = this.rig.toGround(px, py);
    const cell = this.world.grid.cellAt(g.x, g.y);
    if (cell < 0) return undefined;
    const d = this.world.city.districtOf[cell];
    return d >= 0 ? d : undefined;
  }

  /** What a district looks like from what you know: red with its reported infection, green once cured. */
  private wash(w: World, id: number): Rgba {
    const d = w.city.districts[id];
    if (isCured(w, d)) return [COLOR_RGB.cured[0], COLOR_RGB.cured[1], COLOR_RGB.cured[2], CURED_ALPHA];
    const r = reported(w, d);
    const share = r.share ?? r.cases / Math.max(1, d.cells / 10);
    const heat = Math.min(1, share / HEAT_FULL);
    return [255, 50, 60, Math.round(heat * HEAT_ALPHA)];
  }

  /** District borders: faint, the selected one bright, quarantined ones red. Redrawn only when that changes. */
  private drawBorders(w: World, selected: number | null, aim: number | null, picking: boolean): void {
    const sealed = w.city.districts.map((d) => isSealed(w, d));
    const curfew = w.city.districts.map((d) => measuresOf(w, d).curfew);
    const key = `${selected}:${aim}:${picking}:${sealed.join('')}:${curfew.join('')}:${Math.round(this.zoom * 4)}`;
    if (key === this.bordersKey) return;
    this.bordersKey = key;
    const s = this.ground.borders.begin();
    const px = 1 / this.zoom;
    for (const e of this.ground.edges) {
      const red = sealed[e.a] || sealed[e.b];
      const picked = selected !== null && (e.a === selected || e.b === selected);
      const aimed = aim !== null && (e.a === aim || e.b === aim);
      const colour = aimed ? COLOR.hq : red ? COLOR.quarantine : picked || picking ? COLOR.accent : 0xffffff;
      const width = aimed ? 6 * px : red ? 4 * px : picked ? 7 * px : picking ? 3.5 * px : Math.max(0.6, 1.2 * px);
      s.segment(e.x0, e.y0, e.x1, e.y1, 0.27, width, colour, picked && !red && !aimed ? 1 : aimed || red || picking ? 0.9 : 0.4);
    }
    s.end();
  }

  /**
   * The railways and bus routes bringing people into the selected district from outside; their
   * stops stand as models of their own.
   */
  private drawRoutes(w: World, id: number, marks: Sketch, px: number): void {
    const d = w.city.districts[id];
    const width = Math.max(2, 4 * px);
    for (const l of linesInto(w, d)) {
      const colour = l.kind === 'bus' ? ROUTE_COLOUR.bus : ROUTE_COLOUR.train;
      if (l.route.length > 1) marks.line(l.route.map((p) => [p.x, p.y] as Pt), 0.27, width * 1.6, colour, 0.85, false);
    }
  }

  /** A way in from outside, picked out: its whole route, its stop, and any bus or train on it with the way it has left to go. */
  private drawLine(w: World, id: number, marks: Sketch, overhead: Sketch, px: number): void {
    const l = w.transport.lines[id];
    if (!l) return;
    const colour = l.kind === 'bus' ? ROUTE_COLOUR.bus : ROUTE_COLOUR.train;
    if (l.route.length > 1) marks.line(l.route.map((p) => [p.x, p.y] as Pt), 0.27, Math.max(3, 6 * px), colour, 0.9, false);
    for (const v of w.transport.vehicles) {
      if (v.dead || v.line !== id) continue;
      const ahead: Pt[] = [[v.x, v.y], ...v.route.slice(v.at).map((p) => [p.x, p.y] as Pt)];
      if (ahead.length > 1) overhead.line(ahead, 0.4, Math.max(2, 4 * px), COLOR.selection, 0.9, false, false);
      marks.ring(v.x, v.y, 14, 0.3, Math.max(2, 4 * px), COLOR.selection, 1, 24);
    }
  }

  /**
   * A scientist's whole round: the road they are on, the homes still to call at as hops from door
   * to door, and the drive back to their hospital, fainter.
   */
  private drawLens(w: World, view: View, overhead: Sketch, marks: Sketch, px: number, now: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(now / 260);
    if (this.lens === 'cure') {
      for (const s of w.scientists.list) if (!s.dead && s.id !== view.scientist) this.drawScientistWay(w, s, false, overhead, marks, px);
    } else if (this.lens === 'army') {
      for (const s of w.squads.list) if (!s.dead) marks.ring(s.x, s.y, 9 + 3 * pulse, 0.31, Math.max(2, 4 * px), COLOR.squad, 0.95, 24);
      marks.ring(w.city.hq.x, w.city.hq.y, 14, 0.31, Math.max(2, 4 * px), COLOR.hq, 0.95, 32);
    } else if (this.lens === 'virus') {
      for (const h of w.city.homes) {
        if (h.breached || (h.ill.length === 0 && h.suspect === 0)) continue;
        marks.ring(h.x, h.y, Math.max(8, 9 * px) + 3 * pulse, 0.31, Math.max(2, 4 * px), isKnownCase(h) ? COLOR.sick : COLOR.unwell, 0.95, 20);
      }
      let n = 0;
      for (const z of w.zombies.list) {
        if (z.dead || n++ > 600) continue;
        marks.ring(z.x, z.y, 5 + 2 * pulse, 0.31, Math.max(1.5, 3 * px), COLOR.zombie, 0.9, 16);
      }
    }
  }

  private drawScientistWay(w: World, s: Scientist, picked: boolean, overhead: Sketch, marks: Sketch, px: number): void {
    const width = Math.max(2, (picked ? 5 : 3.5) * px);
    const leg = (s.route ?? []).slice(s.at).map((p) => [p.x, p.y] as Pt);
    const here: Pt = [s.x, s.y];
    if (s.phase === 'back') {
      const pts: Pt[] = [here, ...leg];
      if (pts.length > 1) overhead.line(pts, 0.45, width, COLOR.scientist, 0.9, false, false);
    } else {
      const calls = s.stops.slice(s.stop).map((id) => [w.city.homes[id].x, w.city.homes[id].y] as Pt);
      const out: Pt[] = [here, ...(s.phase === 'out' ? leg : []), ...calls.slice(s.phase === 'out' && leg.length ? 1 : 0)];
      if (out.length > 1) overhead.line(out, 0.45, width, COLOR.scientist, 1, false, false);
      for (const [x, y] of calls) marks.ring(x, y, 7, 0.3, 2.5 * px, COLOR.scientist, 0.95, 20);
      const last = out[out.length - 1];
      overhead.line([last, [s.base.x, s.base.y]], 0.45, Math.max(1.5, 2 * px), COLOR.scientist, 0.45, false, false);
    }
    marks.ring(s.base.x, s.base.y, 9, 0.3, 2.5 * px, COLOR.scientist, 0.7, 24);
    marks.ring(s.x, s.y, picked ? 8 : 5, 0.3, 2.5 * px, picked ? COLOR.selection : COLOR.scientist, 0.95, 24);
  }

  /** A picked squad's road ahead, brighter than the others'. */
  private drawSquadWay(w: World, s: Squad, overhead: Sketch, marks: Sketch, px: number): void {
    const pts: Pt[] = [[s.x, s.y]];
    if (s.transit && s.route) for (let k = s.at; k < s.route.length; k++) pts.push([s.route[k].x, s.route[k].y]);
    else if (s.transit && s.path) for (let k = s.pathAt; k < s.path.length; k++) pts.push([w.grid.centreX(s.path[k]), w.grid.centreY(s.path[k])]);
    else if (s.hunt === null && (s.post.x !== s.x || s.post.y !== s.y)) pts.push([s.post.x, s.post.y]);
    if (pts.length < 2) return;
    overhead.line(pts, 0.46, Math.max(2.5, 5 * px), COLOR.selection, 0.9, false, false);
    const end = pts[pts.length - 1];
    marks.ring(end[0], end[1], 9, 0.3, 3 * px, COLOR.selection, 0.95, 24);
  }

  /** Whoever is on their way to the selected home: a scientist's ambulance, a squad's drive. */
  private drawComing(w: World, home: number, overhead: Sketch, marks: Sketch, px: number): void {
    for (const s of w.scientists.list) {
      if (s.dead || s.phase === 'back' || s.stops.indexOf(home) < s.stop) continue;
      const leg = (s.route ?? []).slice(s.at).map((p) => [p.x, p.y] as Pt);
      // Calls still to come before this one, as straight hops from door to door.
      const later = s.stops.slice(s.stop + 1, s.stops.indexOf(home) + 1).map((id) => [w.city.homes[id].x, w.city.homes[id].y] as Pt);
      const pts: Pt[] = [[s.x, s.y], ...leg, ...later];
      if (pts.length > 1) overhead.line(pts, 0.45, Math.max(2, 4 * px), COLOR.scientist, 1, false, false);
      marks.ring(s.x, s.y, 5, 0.3, 2.5 * px, COLOR.scientist, 0.95, 20);
    }
    for (const q of w.squads.list) {
      if (q.dead || (q.clear !== home && q.collect !== home)) continue;
      const pts: Pt[] = [[q.x, q.y]];
      if (q.route) for (let k = q.at; k < q.route.length; k++) pts.push([q.route[k].x, q.route[k].y]);
      else if (q.path) for (let k = q.pathAt; k < q.path.length; k++) pts.push([w.grid.centreX(q.path[k]), w.grid.centreY(q.path[k])]);
      else pts.push([w.city.homes[home].x, w.city.homes[home].y]);
      overhead.line(pts, 0.45, Math.max(2, 4 * px), COLOR.squad, 1, false, false);
      marks.ring(q.x, q.y, 6, 0.3, 2.5 * px, COLOR.squad, 0.95, 20);
    }
  }

  /** The home whose bubble is under a screen point. */
  bubbleAt(px: number, py: number): number | undefined {
    return this.bubbles.pick(this.rig.ray(px, py));
  }

  /** The home or shelter under a screen point, by its whole drawn shape. */
  buildingAt(px: number, py: number): { kind: Kind; id: number } | undefined {
    const ray = this.rig.ray(px, py);
    for (const kind of ['shelter', 'home'] as const) {
      const id = this.buildings.pick(ray, kind, () => true);
      if (id !== undefined) return { kind, id };
    }
    return undefined;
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
    this.momentum = null;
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

  /** Back to the starting view's heading and tilt. */
  recentre(): void {
    this.resetNorth();
    this.rig.resetTilt();
  }

  /** Whether the heading or tilt has moved off the starting view's. */
  get turned(): boolean {
    const full = Math.PI * 2;
    const off = this.rig.angle - Math.round(this.rig.angle / full) * full;
    return Math.abs(off) > 0.01 || Math.abs(this.rig.elevation - ISO_ELEVATION) > 0.01;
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


  /** Flies out to the whole city, as `fit` frames it. */
  overview(): void {
    const from = { ...this.rig.target, zoom: this.zoom };
    this.fit();
    const to = { ...this.rig.target, zoom: this.zoom };
    this.focus(from.x, from.y, from.zoom);
    this.following = null;
    this.flight = { from, to, elapsed: 0 };
  }

  focus(x: number, y: number, zoom: number): void {
    this.rig.target = { x, y };
    this.rig.zoom = Math.min(MAX_ZOOM, Math.max(this.minZoom, zoom));
    this.rig.update();
  }

  flyTo(x: number, y: number, zoom = this.zoom): void {
    this.flight = { from: { ...this.rig.target, zoom: this.zoom }, to: { x, y, zoom: Math.min(MAX_ZOOM, zoom) }, elapsed: 0 };
  }

  /** True while a flyTo is moving the camera. */
  get flying(): boolean {
    return this.flight !== null;
  }

  /**
   * Picks a district up close: centres it and comes in to the zoom where figures appear and the
   * district card follows the view — unless already closer, when it only centres.
   */
  focusDistrict(id: number): void {
    const d = this.world.city.districts[id];
    if (d) this.flyTo(d.x, d.y, Math.max(this.zoom, CLOSE_ZOOM));
  }

  screenToGround(px: number, py: number): { x: number; y: number } {
    return this.rig.toGround(px, py);
  }

  groundToScreen(x: number, y: number, z = 0): { x: number; y: number } {
    return this.rig.toScreen(x, y, z);
  }

  private get minZoom(): number {
    return (Math.min(this.rig.width, this.rig.height) / this.world.map.size) * 0.3;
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

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.gl.setSize(width, height);
    this.rig.resize(width, height);
  }

  /**
   * The sun crosses the sky with the clock (east at dawn, south at noon, west at dusk), low and
   * orange at the ends of the day so shadows stretch; the moon takes the same path overnight.
   * The light fades out near the horizon so the hand-over between them is invisible.
   */
  private light(w: World): void {
    // Night is only a tint: nothing is hidden by the dark.
    const dark = w.dark * NIGHT_SHADE;
    this.lensDim += ((this.lens ? 1 : 0) - this.lensDim) * 0.15;
    const dim = 1 - LENS_DIM * this.lensDim;
    // The sim moves in ticks and the clock in whole minutes; the sun eases along between them, so
    // long low shadows at dawn and dusk sweep rather than jump.
    const target = START_MINUTE + elapsedMinutes(w);
    this.sunMinute = this.sunMinute < 0 || Math.abs(target - this.sunMinute) > SUN_SNAP_MIN ? target : this.sunMinute + (target - this.sunMinute) * SUN_EASE;
    const sky = skyAt(this.sunMinute % 1440);
    const fade = Math.min(1, Math.sin(sky.elevation) / Math.sin(HORIZON_FADE_RAD));
    const low = Math.min(1, sky.elevation / LOW_SUN_RAD);
    if (sky.moon) {
      this.sun.intensity = NIGHT.sun * fade * dim;
      this.sun.color.copy(NIGHT.sunColour);
    } else {
      this.sun.intensity = DAY.sun * fade * dim;
      this.sun.color.copy(LOW_SUN).lerp(DAY.sunColour, low);
    }
    const twilight = 4 * dark * (1 - dark);
    this.hemi.intensity = (DAY.hemi + (NIGHT.hemi - DAY.hemi) * dark) * dim;
    this.hemi.color.copy(DAY.sky).lerp(NIGHT.sky, dark).lerp(TWILIGHT_SKY, twilight * 0.85);
    this.hemi.groundColor.copy(DAY.groundLight).lerp(NIGHT.groundLight, dark);
    this.ground.setLight(dark);
    this.haze.copy(HAZE_DAY).lerp(HAZE_NIGHT, w.dark);

    // Snapped to whole shadow-map texels, so shadow edges hold still as the view pans.
    const texel = (2 * Math.max(this.shadowReach, SHADOW_MIN_M)) / SHADOW_MAP;
    const x = Math.round(this.rig.target.x / texel) * texel;
    const y = Math.round(this.rig.target.y / texel) * texel;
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

function skyAt(minute: number): { azimuth: number; elevation: number; moon: boolean } {
  const day = minute >= SUNRISE_MIN && minute < SUNSET_MIN;
  const phase = day ? (minute - SUNRISE_MIN) / (SUNSET_MIN - SUNRISE_MIN) : ((minute - SUNSET_MIN + 1440) % 1440) / (1440 - (SUNSET_MIN - SUNRISE_MIN));
  return {
    azimuth: Math.PI * phase,
    elevation: Math.max(0.01, Math.sin(Math.PI * phase) * (day ? SUN_MAX_RAD : MOON_MAX_RAD)),
    moon: !day,
  };
}

const rgbOf = (c: number): [number, number, number] => [(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff];
const COLOR_RGB = { cured: rgbOf(COLOR.cured) };
