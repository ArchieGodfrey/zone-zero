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
import type { World } from '../game/core/world.ts';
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
const SELECTED_COLOR = new Color(0xffffff);
const ZOMBIE_COLOR = new Color(COLOR.zombie);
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

  constructor(parent: Object3D) {
    const ghost = new MeshBasicMaterial({ transparent: true, opacity: GHOST_OPACITY, depthTest: false, depthWrite: false });
    this.people = new Crowd(parent, figureGeometry(), new MeshLambertMaterial(), ghost);
    this.zombies = new Crowd(parent, zombieGeometry(), new MeshLambertMaterial({ emissive: ZOMBIE_GLOW }), ghost);
  }

  /** `animS` only runs while the game does; `selected` squads are drawn in white. */
  sync(w: World, zoom: number, animS: number, selected: ReadonlySet<number>): void {
    this.people.begin(w.squads.list.length * 4);
    this.zombies.begin(w.zombies.list.length);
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
    for (const z of w.zombies.list) if (!z.dead) place(this.zombies, z.id, z.x, z.y, z.heading, ZOMBIE_COLOR);
    for (const s of w.squads.list) {
      if (s.dead) continue;
      const colour = selected.has(s.id) ? SELECTED_COLOR : SQUAD_COLOR;
      for (let k = 0; k < 4; k++) {
        const a = s.heading + Math.PI / 4 + (k * Math.PI) / 2;
        const spread = FORMATION_M * base;
        place(this.people, s.id * 4 + k, s.x + Math.cos(a) * spread, s.y + Math.sin(a) * spread, s.heading, colour);
      }
    }
    this.people.end(true);
    this.zombies.end(true);
  }
}
