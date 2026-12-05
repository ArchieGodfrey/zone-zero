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
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { World } from '../game/core/world.ts';
import { ZOMBIES } from '../game/features/zombies/config.ts';
import type { Sketch } from './sketch.ts';
import { COLOR } from './palette.ts';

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
/** Silhouettes drawn through the buildings, so people behind tall blocks still read. */
const GHOST_OPACITY = 0.28;
const SQUAD_COLOR = new Color(COLOR.squad);
const HEALTHY_COLOR = new Color(COLOR.healthy);
const SICK_COLOR = new Color(COLOR.sick);
const SELECTED_COLOR = new Color(0xffffff);
const ZOMBIE_COLOR = new Color(COLOR.zombie);
/** Some of the dead are further gone than others. */
const ROT_COLOR = new Color(0x6b7a4a);
const CORPSE_COLOR = new Color(0x4a1a1e);
const BLOOD = 0x5a0a10;
const LUNGE_S = 0.35;
const FALL_S = 0.45;
const CORPSE_S = 6;
const STAIN_S = 40;
const MAX_STAINS = 600;
/** Zombies glow faintly so they still read as danger in the dark. */
const ZOMBIE_GLOW = 0x4a0008;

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

/** Squads as four soldiers each; zombies in their own crowd with their own shape. */
export class Agents {
  private readonly people: Crowd;
  private readonly zombies: Crowd;
  private readonly matrix = new Float32Array(16);
  private readonly last = new Map<number, { x: number; y: number }>();
  /** The dead that have just been put down, falling and then lying where they fell. */
  private readonly corpses = new Map<number, { x: number; y: number; heading: number; at: number }>();
  /** Where the dead fell, and when, for blood on the ground. */
  private readonly stains: { x: number; y: number; at: number; size: number }[] = [];
  private readonly seen = new Map<number, { x: number; y: number; heading: number }>();
  private readonly m4 = new Matrix4();
  private readonly q = new Quaternion();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly pos = new Vector3();
  private readonly size = new Vector3();
  private readonly tint = new Color();

  constructor(parent: Object3D) {
    const ghost = new MeshBasicMaterial({ transparent: true, opacity: GHOST_OPACITY, depthTest: false, depthWrite: false });
    this.people = new Crowd(parent, figureGeometry(), new MeshLambertMaterial(), ghost);
    this.zombies = new Crowd(parent, zombieGeometry(), new MeshLambertMaterial({ emissive: ZOMBIE_GLOW }), ghost);
  }

  /** `animS` only runs while the game does; `selected` squads are drawn in white. */
  sync(w: World, zoom: number, animS: number, selected: ReadonlySet<number>): void {
    this.people.begin(w.squads.list.length * 4 + w.commuters.list.length);
    this.zombies.begin(w.zombies.list.length + this.corpses.size);
    const base = Math.min(MAX_SCALE, Math.max(BASE_SCALE, MIN_FIGURE_PX / (FIGURE_HEIGHT_M * zoom)));
    const place = (crowd: Crowd, id: number, x: number, y: number, heading: number, colour: Color) => {
      // Movement since the last frame decides whether a figure bobs as it walks.
      const prev = this.last.get(id);
      const moving = prev !== undefined && Math.hypot(prev.x - x, prev.y - y) > MOVING * 0.05;
      this.last.set(id, { x, y });
      const scale = crowd === this.zombies ? base * ZOMBIE_SCALE : base;
      const lift = moving ? Math.abs(Math.sin(animS * 9 + id)) * BOB_M * scale : 0;
      const c = Math.cos(-heading) * scale;
      const s = Math.sin(-heading) * scale;
      const m = this.matrix;
      m.set([c, 0, -s, 0, 0, scale, 0, 0, s, 0, c, 0, x, lift, y, 1]);
      crowd.push(m, colour);
    };
    this.syncZombies(w, base * ZOMBIE_SCALE, animS);
    for (const s of w.squads.list) {
      if (s.dead) continue;
      const colour = selected.has(s.id) ? SELECTED_COLOR : SQUAD_COLOR;
      for (let k = 0; k < 4; k++) {
        const a = s.heading + Math.PI / 4 + (k * Math.PI) / 2;
        const spread = FORMATION_M * base;
        place(this.people, s.id * 4 + k, s.x + Math.cos(a) * spread, s.y + Math.sin(a) * spread, s.heading, colour);
      }
    }
    for (const c of w.commuters.list) {
      if (c.dead) continue;
      place(this.people, c.id, c.x, c.y, c.heading, c.health === 'sick' ? SICK_COLOR : HEALTHY_COLOR);
    }
    this.people.end(true);
    this.zombies.end(true);
  }

  /**
   * The dead lurch: a rolling, uneven gait that differs from one to the next, a lunge as they
   * strike, and a fall when they are put down. Ones that vanish are taken as killed.
   */
  private syncZombies(w: World, scale: number, t: number): void {
    const alive = new Set<number>();
    for (const z of w.zombies.list) {
      if (z.dead) continue;
      alive.add(z.id);
      this.seen.set(z.id, { x: z.x, y: z.y, heading: z.heading });
      const phase = t * (3.2 + (z.id % 7) * 0.25) + z.id;
      const prev = this.last.get(z.id);
      const moving = prev !== undefined && Math.hypot(prev.x - z.x, prev.y - z.y) > 0.003;
      this.last.set(z.id, { x: z.x, y: z.y });
      // Just struck: thrown forward, easing back as the next blow winds up.
      const lunge = Math.max(0, (z.cooldown - (ZOMBIES.attackSeconds - LUNGE_S)) / LUNGE_S);
      const roll = (moving ? 0.22 : 0.08) * Math.sin(phase);
      const pitch = 0.15 + (moving ? 0.08 * Math.abs(Math.sin(phase * 2)) : 0) + lunge * 0.5;
      const bob = moving ? Math.abs(Math.sin(phase)) * BOB_M * scale * 1.4 : 0;
      const reach = lunge * 0.9 * scale;
      const x = z.x + Math.cos(z.heading) * reach;
      const y = z.y + Math.sin(z.heading) * reach;
      // Each its own shade of rot.
      this.tint.copy(ZOMBIE_COLOR).lerp(ROT_COLOR, ((z.id * 37) % 100) / 220);
      this.compose(x, bob, y, z.heading, pitch, roll, scale);
      this.zombies.push(this.m4.elements as unknown as Float32Array, this.tint);
    }
    for (const [id, last] of this.seen) {
      if (alive.has(id)) continue;
      this.seen.delete(id);
      this.last.delete(id);
      this.corpses.set(id, { ...last, at: t });
      this.stains.push({ x: last.x, y: last.y, at: t, size: 0.8 + ((id * 13) % 10) / 10 });
    }
    if (this.stains.length > MAX_STAINS) this.stains.splice(0, this.stains.length - MAX_STAINS);
    for (const [id, c] of this.corpses) {
      const age = t - c.at;
      if (age > CORPSE_S) {
        this.corpses.delete(id);
        continue;
      }
      const fall = Math.min(1, age / FALL_S);
      // Topples forward onto its face, then sinks into the ground as it fades from the scene.
      const sink = age > CORPSE_S - 1 ? (age - (CORPSE_S - 1)) * scale : 0;
      this.compose(c.x, -sink, c.y, c.heading, 0.15 + fall * (Math.PI / 2 - 0.15), 0, scale);
      this.zombies.push(this.m4.elements as unknown as Float32Array, CORPSE_COLOR);
    }
  }

  /** Blood where the dead fell, fading over time. */
  drawStains(marks: Sketch, t: number): void {
    for (const s of this.stains) {
      const age = t - s.at;
      if (age > STAIN_S) continue;
      const fade = 1 - age / STAIN_S;
      marks.disc(s.x, s.y, 1.6 * s.size, 0.06, BLOOD, 0.55 * fade, 10);
      marks.disc(s.x + 0.7 * s.size, s.y - 0.4 * s.size, 0.7 * s.size, 0.06, BLOOD, 0.45 * fade, 8);
    }
  }

  private compose(x: number, lift: number, y: number, heading: number, pitch: number, roll: number, scale: number): void {
    // Figures face +x; the ground is x/z, with y up.
    this.euler.set(roll, -heading, -pitch, 'YXZ');
    this.q.setFromEuler(this.euler);
    this.pos.set(x, lift, y);
    this.size.set(scale, scale, scale);
    this.m4.compose(this.pos, this.q, this.size);
  }
}
