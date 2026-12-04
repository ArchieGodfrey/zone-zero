import { indoors } from '../sim/logistics.ts';
import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  RingGeometry,
  SphereGeometry,
  type Material,
  type BufferGeometry,
  type Object3D,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isSymptomatic } from '../sim/civilians.ts';
import { VISION } from '../sim/config.ts';
import type { Civilian, Squad, World } from '../sim/world.ts';
import { COLOR, INTENT_COLOR, type CivilianLook } from './palette.ts';
import type { Sketch } from './sketch.ts';

const FIGURE_HEIGHT_M = 1.9;
/** Figures never shrink below this many pixels tall, so crowds still read when zoomed out. */
const MIN_FIGURE_PX = 16;
/** Figures are drawn larger than life so they read against buildings, as strategy games do. */
const BASE_SCALE = 1.7;
const ZOMBIE_SCALE = 1.15;
const MAX_SCALE = 6;
const MOVING = 0.25;
const BOB_M = 0.12;
const FORMATION_M = 1.3;
const ARROW_REFRESH_MS = 400;
const LAST_SEEN_BUCKET_M = 40;
const ARROW_BUCKET_M = 45;
const ARROW_MIN_GROUP = 4;
const ARROW_MIN_PX = 26;
const ARROW_MAX_PX = 60;
/** Silhouettes drawn through the buildings, so people behind tall blocks still read. */
const GHOST_OPACITY = 0.28;
const SQUAD_COLOR = new Color(COLOR.squad);
const SELECTED_COLOR = new Color(0xffffff);
const ZOMBIE_COLOR = new Color(COLOR.zombie);
/** Zombies glow faintly so they still read as danger in the dark. */
const ZOMBIE_GLOW = 0x4a0008;
const CREW_COLOR = new Color(COLOR.crew);
const LOOK_COLOR = Object.fromEntries(Object.entries(INTENT_COLOR).map(([k, v]) => [k, new Color(v)])) as Record<CivilianLook, Color>;

interface GroupArrow {
  x: number;
  y: number;
  dx: number;
  dy: number;
  count: number;
  color: number;
}

export function figureGeometry(): BufferGeometry {
  const body = new CapsuleGeometry(0.36, 0.95, 3, 8).translate(0, 0.83, 0);
  const head = new SphereGeometry(0.3, 10, 8).translate(0, 1.72, 0);
  return mergeGeometries([body.toNonIndexed(), head.toNonIndexed()]) ?? body;
}

/**
 * Hunched forward (+x) with arms reaching out, over a flat ring that marks each one on the
 * ground: a different silhouette from the living even when tiny.
 */
function zombieGeometry(): BufferGeometry {
  const lean = -0.45;
  const body = new CapsuleGeometry(0.42, 0.95, 3, 8).rotateZ(lean).translate(0.22, 0.86, 0);
  const head = new SphereGeometry(0.32, 10, 8).translate(0.6, 1.55, 0);
  const arm = (side: number) => new BoxGeometry(0.95, 0.18, 0.18).translate(0.78, 1.28, side * 0.32).toNonIndexed();
  const ring = new RingGeometry(0.85, 1.2, 20).rotateX(-Math.PI / 2).translate(0, 0.06, 0);
  return mergeGeometries([body.toNonIndexed(), head.toNonIndexed(), arm(1), arm(-1), ring.toNonIndexed()]) ?? body;
}

/** One instanced draw of figures sharing a shape, plus their see-through ghosts. */
class Crowd {
  mesh: InstancedMesh;
  ghosts: InstancedMesh;
  n = 0;
  private readonly parent: Object3D;
  private readonly geometry: BufferGeometry;
  private readonly material: Material;
  private readonly ghostMaterial: Material;

  constructor(parent: Object3D, geometry: BufferGeometry, material: Material, ghostMaterial: Material) {
    this.parent = parent;
    this.geometry = geometry;
    this.material = material;
    this.ghostMaterial = ghostMaterial;
    [this.mesh, this.ghosts] = this.make(1024);
  }

  begin(need: number): void {
    this.n = 0;
    if (need <= this.mesh.instanceMatrix.count) return;
    for (const m of [this.mesh, this.ghosts]) {
      this.parent.remove(m);
      m.dispose();
    }
    [this.mesh, this.ghosts] = this.make(need * 2);
  }

  push(matrix: Float32Array, colour: Color): void {
    this.mesh.instanceMatrix.array.set(matrix, this.n * 16);
    this.mesh.setColorAt(this.n, colour);
    this.n++;
  }

  end(ghosts: boolean): void {
    const n = this.n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0, n * 16);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.clearUpdateRanges();
      this.mesh.instanceColor.addUpdateRange(0, n * 3);
      this.mesh.instanceColor.needsUpdate = true;
    }
    this.ghosts.count = ghosts ? n : 0;
  }

  private make(capacity: number): [InstancedMesh, InstancedMesh] {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.setColorAt(0, SQUAD_COLOR);
    mesh.instanceColor?.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    const ghosts = new InstancedMesh(this.geometry, this.ghostMaterial, capacity);
    ghosts.instanceMatrix = mesh.instanceMatrix;
    ghosts.instanceColor = mesh.instanceColor;
    ghosts.count = 0;
    ghosts.frustumCulled = false;
    ghosts.renderOrder = 900;
    this.parent.add(mesh, ghosts);
    return [mesh, ghosts];
  }
}

/**
 * People, squads and work crews in one crowd; zombies in another with their own shape. Only
 * what your people can see is drawn: zombies and civilians in the fog stay hidden.
 */
export class Agents {
  private readonly people: Crowd;
  private readonly zombies: Crowd;
  private readonly lastSeen = new Map<number, { x: number; y: number; t: number }>();
  private arrows: GroupArrow[] = [];
  private arrowsAt = -Infinity;
  private readonly matrix = new Float32Array(16);

  constructor(parent: Object3D) {
    const ghost = new MeshBasicMaterial({ transparent: true, opacity: GHOST_OPACITY, depthTest: false, depthWrite: false });
    this.people = new Crowd(parent, figureGeometry(), new MeshLambertMaterial(), ghost);
    this.zombies = new Crowd(parent, zombieGeometry(), new MeshLambertMaterial({ emissive: ZOMBIE_GLOW }), ghost);
  }

  /** `ghosts`: also draw silhouettes through buildings. `animS` only runs while the game does. */
  sync(w: World, zoom: number, animS: number, ghosts: boolean, selected: ReadonlySet<Squad>): void {
    this.people.begin(w.civilians.length + w.squads.length * 4 + w.crews.length);
    this.zombies.begin(w.zombies.length);
    const base = Math.min(MAX_SCALE, Math.max(BASE_SCALE, MIN_FIGURE_PX / (FIGURE_HEIGHT_M * zoom)));
    const t = animS;
    const place = (crowd: Crowd, x: number, y: number, vx: number, vy: number, id: number, colour: Color, facing?: number) => {
      const scale = crowd === this.zombies ? base * ZOMBIE_SCALE : base;
      const moving = Math.abs(vx) + Math.abs(vy) > MOVING;
      const lift = moving ? Math.abs(Math.sin(t * 9 + id)) * BOB_M * scale : 0;
      const heading = moving ? Math.atan2(vy, vx) : (facing ?? 0);
      const c = Math.cos(-heading) * scale;
      const s = Math.sin(-heading) * scale;
      const m = this.matrix;
      m[0] = c;
      m[1] = 0;
      m[2] = -s;
      m[3] = 0;
      m[4] = 0;
      m[5] = scale;
      m[6] = 0;
      m[7] = 0;
      m[8] = s;
      m[9] = 0;
      m[10] = c;
      m[11] = 0;
      m[12] = x;
      m[13] = lift;
      m[14] = y;
      m[15] = 1;
      crowd.push(m, colour);
    };

    for (const c of w.civilians) {
      if (!seen(w, c.x, c.y)) continue;
      place(this.people, c.x, c.y, c.vx, c.vy, c.id, LOOK_COLOR[lookOf(c)]);
    }
    for (const z of w.zombies) {
      if (!z.visible) continue;
      this.lastSeen.set(z.id, { x: z.x, y: z.y, t: w.t });
      // Standing zombies sway on the spot rather than all facing east.
      place(this.zombies, z.x, z.y, z.vx, z.vy, z.id, ZOMBIE_COLOR, z.id * 2.39);
    }
    for (const s of w.squads) {
      if (s.inside) continue;
      const colour = selected.has(s) ? SELECTED_COLOR : SQUAD_COLOR;
      for (let k = 0; k < 4; k++) {
        const a = s.heading + Math.PI / 4 + (k * Math.PI) / 2;
        const spread = FORMATION_M * base;
        place(this.people, s.x + Math.cos(a) * spread, s.y + Math.sin(a) * spread, s.vx, s.vy, s.id + k, colour);
      }
    }
    for (const c of w.crews) if (!c.dead && !indoors(w, c)) place(this.people, c.x, c.y, c.vx, c.vy, c.id, CREW_COLOR);
    this.people.end(ghosts);
    this.zombies.end(ghosts);

    const now = performance.now();
    if (now - this.arrowsAt > ARROW_REFRESH_MS) {
      this.arrowsAt = now;
      this.arrows = groupArrows(w);
    }
  }

  /** Where zombies that slipped out of view were last seen, grouped, with how long ago. */
  lastSeenSpots(w: World): { x: number; y: number; count: number; age: number }[] {
    const visible = new Set<number>();
    for (const z of w.zombies) if (z.visible) visible.add(z.id);
    const groups = new Map<string, { sx: number; sy: number; count: number; age: number }>();
    for (const [id, seen] of this.lastSeen) {
      if (visible.has(id)) continue;
      const key = `${Math.floor(seen.x / LAST_SEEN_BUCKET_M)},${Math.floor(seen.y / LAST_SEEN_BUCKET_M)}`;
      const g = groups.get(key) ?? { sx: 0, sy: 0, count: 0, age: Infinity };
      g.sx += seen.x;
      g.sy += seen.y;
      g.count++;
      g.age = Math.min(g.age, w.t - seen.t);
      groups.set(key, g);
    }
    return [...groups.values()].map((g) => ({ x: g.sx / g.count, y: g.sy / g.count, count: g.count, age: g.age })).sort((a, b) => a.age - b.age);
  }

  /** Fading markers where zombies were last seen before slipping out of view. */
  drawLastSeen(s: Sketch, w: World, zoom: number): void {
    const visible = new Set<number>();
    for (const z of w.zombies) if (z.visible) visible.add(z.id);
    const px = 1 / zoom;
    for (const [id, seen] of this.lastSeen) {
      const age = w.t - seen.t;
      if (age > VISION.lastSeenSeconds || age < 0) {
        this.lastSeen.delete(id);
        continue;
      }
      if (visible.has(id)) continue;
      const alpha = 0.7 * (1 - age / VISION.lastSeenSeconds);
      const r = 5 * px;
      s.ring(seen.x, seen.y, r, 0.3, 1.5 * px, COLOR.zombie, alpha, 16);
      s.segment(seen.x - r * 0.6, seen.y - r * 0.6, seen.x + r * 0.6, seen.y + r * 0.6, 0.3, 1.5 * px, COLOR.zombie, alpha);
    }
  }

  /** Arrows showing where groups of people with the same intent are heading. */
  drawArrows(s: Sketch, zoom: number): void {
    const px = 1 / zoom;
    for (const a of this.arrows) {
      const len = Math.hypot(a.dx, a.dy) || 1;
      const ux = a.dx / len;
      const uy = a.dy / len;
      const reach = Math.min(ARROW_MAX_PX, ARROW_MIN_PX + a.count * 1.5) * px;
      const tipX = a.x + ux * reach;
      const tipY = a.y + uy * reach;
      const head = 7 * px;
      const width = Math.min(5, 2 + a.count / 15) * px;
      s.segment(a.x, a.y, tipX, tipY, 0.3, width, a.color, 0.85);
      const side = (turn: number) => [tipX + (ux * Math.cos(turn) - uy * Math.sin(turn)) * head, tipY + (ux * Math.sin(turn) + uy * Math.cos(turn)) * head] as const;
      const [lx, ly] = side(2.5);
      const [rx, ry] = side(-2.5);
      s.triangle(tipX + ux * head, tipY + uy * head, lx, ly, rx, ry, 0.3, a.color, 0.9);
    }
  }

}

const seen = (w: World, x: number, y: number) => w.visible[w.grid.cellAt(x, y)] === 1;

const lookOf = (c: Civilian): CivilianLook => (isSymptomatic(c) ? 'symptomatic' : c.intent);

function groupArrows(w: World): GroupArrow[] {
  const groups = new Map<string, { sx: number; sy: number; vx: number; vy: number; n: number; look: CivilianLook }>();
  for (const c of w.civilians) {
    if (Math.abs(c.vx) + Math.abs(c.vy) <= MOVING || c.intent === 'idle' || !seen(w, c.x, c.y)) continue;
    const look = lookOf(c);
    const key = `${look}:${Math.floor(c.x / ARROW_BUCKET_M)},${Math.floor(c.y / ARROW_BUCKET_M)}`;
    const g = groups.get(key);
    if (g) {
      g.sx += c.x;
      g.sy += c.y;
      g.vx += c.vx;
      g.vy += c.vy;
      g.n++;
    } else {
      groups.set(key, { sx: c.x, sy: c.y, vx: c.vx, vy: c.vy, n: 1, look });
    }
  }
  const arrows: GroupArrow[] = [];
  for (const g of groups.values()) {
    if (g.n < ARROW_MIN_GROUP || Math.hypot(g.vx, g.vy) / g.n < MOVING) continue;
    arrows.push({ x: g.sx / g.n, y: g.sy / g.n, dx: g.vx, dy: g.vy, count: g.n, color: INTENT_COLOR[g.look] });
  }
  return arrows;
}
