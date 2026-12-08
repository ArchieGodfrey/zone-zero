import { BoxGeometry, BufferAttribute, type BufferGeometry, CircleGeometry, Color, ConeGeometry, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, MeshLambertMaterial, type Object3D, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Point } from '../game/core/types.ts';
import type { World } from '../game/core/world.ts';
import type { Vehicle, VehicleKind } from '../game/features/transport/types.ts';
import type { Counters } from './counters.ts';
import { activeBooths } from '../game/features/testing/queries.ts';
import { COLOR } from './palette.ts';

/** Vehicles are drawn a little larger than life, like the figures, so they read from above. */
const SCALE = 1.4;
const CARRIAGES = 3;
const CARRIAGE_M = 19;
/** Vehicles are white unless someone aboard is unwell (green) or a known case (red): colour means health, nothing else. */
const HEALTHY = new Color(0xe9ecef);
const SICK = new Color(COLOR.sick);
const UNWELL = new Color(COLOR.unwell);
const TESTING = new Color(COLOR.testing);
const SQUAD = new Color(COLOR.squad);
/** The red of the scientists' ambulance: stripes, roof cross and light bar. */
const AMBULANCE_RED = new Color(0xe14b4b);
/** The siren's other colour: the light bar flashes between red and blue. */
const SIREN_BLUE = new Color(0x3f6cff);
/** How long the bar holds one colour before switching, in real milliseconds. */
const SIREN_HALF_PERIOD_MS = 450;
/** Metres a helicopter flies above the ground: clear of all but the tallest towers. */
export const HELI_ALT_M = 60;
/** Rotor turns a second, in real time. */
const ROTOR_TURNS_PER_S = 3;
/** The spotlight's pool on the ground, in metres across. */
const SPOT_RADIUS_M = 9;
const SPOT = new Color(0xfff1c2);
/** A helicopter is drawn bigger than the other vehicles: high up, it would be lost otherwise. */
const HELI_SCALE = 2.6;
/** On-screen sizes of the zoomed-out blocks, in pixels: length by width. */
const BLOCK_PX: Record<VehicleKind, [number, number]> = { car: [5, 5], bus: [13, 5], train: [26, 6] };

type Part = [size: [number, number, number], at: [number, number, number], shade: number | [number, number, number]];

/**
 * Boxes merged into one shape, each part shaded so a single instance colour tints the body and
 * leaves the glass dark. A part may carry an explicit RGB instead of a grey shade: the instance
 * colour multiplies over the top, so a red part stays red on a white body.
 */
function voxels(parts: Part[]): BufferGeometry {
  const geos = parts.map(([[l, h, w], [x, y, z], shade]) => {
    const g = new BoxGeometry(l, h, w).translate(x, y, z).toNonIndexed();
    const n = g.getAttribute('position').count;
    const [r, gr, b] = Array.isArray(shade) ? shade : [shade, shade, shade];
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = r;
      col[i * 3 + 1] = gr;
      col[i * 3 + 2] = b;
    }
    g.setAttribute('color', new BufferAttribute(col, 3));
    return g;
  });
  return mergeGeometries(geos) ?? geos[0];
}

const MODELS: Record<VehicleKind, Part[]> = {
  car: [
    [[4.2, 0.9, 1.9], [0, 0.65, 0], 1],
    [[2.2, 0.75, 1.7], [-0.3, 1.45, 0], 0.3],
    [[0.2, 0.3, 1.5], [2.1, 0.8, 0], 1.4],
  ],
  bus: [
    [[11, 2.4, 2.5], [0, 1.55, 0], 1],
    [[10.6, 0.8, 2.56], [0, 2.1, 0], 0.25],
    [[0.2, 1.2, 2.2], [5.5, 1.9, 0], 0.25],
  ],
  train: [
    [[CARRIAGE_M - 1, 3, 2.8], [0, 1.9, 0], 1],
    [[CARRIAGE_M - 1.4, 0.7, 2.86], [0, 2.3, 0], 0.3],
    [[CARRIAGE_M - 1, 0.3, 2.9], [0, 3.5, 0], 0.7],
  ],
};

/**
 * The scientists' ambulance: the car's shape made boxier and taller, white with a red stripe
 * along each side and a red cross on the roof, so it reads as an ambulance from above. The light
 * bar is drawn separately, unlit, by the vanLights fleet.
 */
const AMBULANCE: Part[] = [
  [[4.8, 1.5, 2], [0, 0.95, 0], 1],
  [[0.7, 0.5, 1.8], [1.85, 1.45, 0], 0.25],
  [[4.8, 0.4, 0.08], [0, 1, 1.04], [AMBULANCE_RED.r, AMBULANCE_RED.g, AMBULANCE_RED.b]],
  [[4.8, 0.4, 0.08], [0, 1, -1.04], [AMBULANCE_RED.r, AMBULANCE_RED.g, AMBULANCE_RED.b]],
  [[1.1, 0.08, 0.36], [-0.7, 1.74, 0], [AMBULANCE_RED.r, AMBULANCE_RED.g, AMBULANCE_RED.b]],
  [[0.36, 0.08, 1.1], [-0.7, 1.74, 0], [AMBULANCE_RED.r, AMBULANCE_RED.g, AMBULANCE_RED.b]],
  [[0.2, 0.3, 1.6], [2.4, 0.75, 0], 1.4],
];

/** A testing booth: a cabin with a barrier arm across the road. */
const BOOTH: Part[] = [
  [[2.6, 3.4, 2.6], [0, 1.7, -3.6], 1],
  [[2.9, 0.6, 2.9], [0, 3.6, -3.6], 0.4],
  [[0.35, 0.35, 7], [0.9, 1.4, 0], 1.2],
  [[0.4, 1.4, 0.4], [0.9, 0.7, 3.4], 0.6],
];

/** A squad's helicopter: cabin, tail boom, fin and skids; its rotor turns on its own. */
const HELI: Part[] = [
  [[3.6, 1.8, 2], [0, 0.9, 0], 1],
  [[1.2, 1, 1.8], [1.6, 0.8, 0], 0.3],
  [[4, 0.4, 0.4], [-3.6, 1.2, 0], 1],
  [[0.6, 1.2, 0.2], [-5.5, 1.7, 0], 1],
  [[0.6, 0.6, 0.6], [0, 2, 0], 0.5],
  [[3.4, 0.15, 0.15], [0, 0.05, 0.8], 0.4],
  [[3.4, 0.15, 0.15], [0, 0.05, -0.8], 0.4],
];
const ROTOR: Part[] = [
  [[9, 0.1, 0.5], [0, 2.35, 0], 0.4],
  [[0.5, 0.1, 9], [0, 2.35, 0], 0.4],
];

class Fleet {
  mesh: InstancedMesh;
  n = 0;
  private readonly parent: Object3D;
  private readonly geometry: BufferGeometry;
  private readonly material: MeshLambertMaterial | MeshBasicMaterial;

  constructor(parent: Object3D, geometry: BufferGeometry, material: MeshLambertMaterial | MeshBasicMaterial) {
    this.parent = parent;
    this.geometry = geometry;
    this.material = material;
    this.mesh = this.make(64);
  }

  begin(need: number): void {
    this.n = 0;
    if (need <= this.mesh.instanceMatrix.count) return;
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    this.mesh = this.make(need * 2);
  }

  push(m: Matrix4, colour: Color): void {
    this.mesh.setMatrixAt(this.n, m);
    this.mesh.setColorAt(this.n, colour);
    this.n++;
  }

  end(visible: boolean): void {
    this.mesh.count = visible ? this.n : 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private make(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.setColorAt(0, SICK);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.parent.add(mesh);
    return mesh;
  }
}

/**
 * Cars, buses and trains as small voxel models; zoomed out, as blocks on the map. A vehicle with
 * someone visibly sick aboard carries a green marker over it.
 */
export class Vehicles {
  private readonly fleets: Record<VehicleKind, Fleet>;
  /** Response teams on their way: a car on the roads, or a helicopter in the air. */
  private readonly squadCars: Fleet;
  private readonly helis: Fleet;
  private readonly rotors: Fleet;
  /** A helicopter's searchlight: a faint cone down to a pool of light on the ground. */
  private readonly beams: Fleet;
  private readonly pools: Fleet;
  private readonly booths: Fleet;
  /** People driving to a test centre. */
  private readonly visitorCars: Fleet;
  /** Scientists' ambulances, and the flashing siren bar on each roof that tells them apart. */
  private readonly vans: Fleet;
  private readonly vanLights: Fleet;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly pos = new Vector3();
  private readonly size = new Vector3(SCALE, SCALE, SCALE);

  constructor(parent: Object3D) {
    const body = new MeshLambertMaterial({ vertexColors: true });
    this.fleets = {
      car: new Fleet(parent, voxels(MODELS.car), body),
      bus: new Fleet(parent, voxels(MODELS.bus), body),
      train: new Fleet(parent, voxels(MODELS.train), body),
    };
    this.squadCars = new Fleet(parent, voxels(MODELS.car), body);
    this.helis = new Fleet(parent, voxels(HELI), body);
    this.rotors = new Fleet(parent, voxels(ROTOR), body);
    const light = (opacity: number) => new MeshBasicMaterial({ transparent: true, opacity, depthWrite: false });
    this.beams = new Fleet(parent, new ConeGeometry(SPOT_RADIUS_M, 1, 24, 1, true).translate(0, -0.5, 0), light(0.16));
    this.pools = new Fleet(parent, new CircleGeometry(SPOT_RADIUS_M, 24).rotateX(-Math.PI / 2), light(0.45));
    this.booths = new Fleet(parent, voxels(BOOTH), body);
    this.visitorCars = new Fleet(parent, voxels(MODELS.car), body);
    this.vans = new Fleet(parent, voxels(AMBULANCE), body);
    this.vanLights = new Fleet(parent, new BoxGeometry(1.2, 0.35, 1.5).translate(1.3, 1.9, 0), new MeshBasicMaterial());
  }

  /** Whether a squad is drawn as its vehicle rather than as soldiers on foot. */
  static riding(s: { team: string; parked: unknown }): boolean {
    return s.team !== 'foot' && s.parked === null;
  }

  sync(w: World, counters: Counters | null, zoom: number): void {
    const list = w.transport.vehicles;
    for (const f of Object.values(this.fleets)) f.begin(list.length * CARRIAGES);
    for (const v of list) {
      if (v.dead) continue;
      const colour = colourOf(v);
      if (counters) {
        const [l, wd] = BLOCK_PX[v.kind];
        counters.blocks.pushRect(v.x, v.y, v.heading, l / zoom, wd / zoom, colourOf(v));
        continue;
      }
      if (v.kind === 'train') {
        for (let k = 0; k < CARRIAGES; k++) {
          const p = behind(v, (k + 0.5) * CARRIAGE_M * SCALE);
          this.place(p.x, p.y, p.heading);
          this.fleets.train.push(this.m, colour);
        }
      } else {
        this.place(v.x, v.y, v.heading);
        this.fleets[v.kind].push(this.m, colour);
      }
    }
    const n = w.squads.list.length;
    for (const f of [this.squadCars, this.helis, this.rotors, this.beams, this.pools]) f.begin(n);
    const spin = ((performance.now() / 1000) * ROTOR_TURNS_PER_S * Math.PI * 2) % (Math.PI * 2);
    for (const s of w.squads.list) {
      if (s.dead || s.team === 'foot') continue;
      // In it, or left standing while the squad is out on foot.
      const v = s.parked ?? s;
      const flying = s.parked === null && s.team === 'heli';
      if (s.team === 'car') {
        this.place(v.x, v.y, v.heading);
        this.squadCars.push(this.m, SQUAD);
        continue;
      }
      const lift = flying ? HELI_ALT_M / SCALE : 0;
      this.place(v.x, v.y, v.heading, lift, HELI_SCALE);
      this.helis.push(this.m, SQUAD);
      this.place(v.x, v.y, v.heading - (flying ? spin : 0), lift, HELI_SCALE);
      this.rotors.push(this.m, SQUAD);
      if (!flying) continue;
      this.q.identity();
      this.pos.set(v.x, HELI_ALT_M, v.y);
      this.m.compose(this.pos, this.q, new Vector3(1, HELI_ALT_M, 1));
      this.beams.push(this.m, SPOT);
      this.pos.set(v.x, 0.4, v.y);
      this.m.compose(this.pos, this.q, new Vector3(1, 1, 1));
      this.pools.push(this.m, SPOT);
    }
    const booths = activeBooths(w);
    this.booths.begin(booths.length);
    for (const b of booths) {
      if (counters) {
        counters.blocks.pushRect(b.x, b.y, b.heading, 4 / zoom, 4 / zoom, TESTING);
        continue;
      }
      this.place(b.x, b.y, b.heading);
      this.booths.push(this.m, TESTING);
    }
    this.visitorCars.begin(w.testing.visitors.length);
    for (const v of w.testing.visitors) {
      if (v.dead || !v.driving) continue;
      if (counters) {
        counters.blocks.pushRect(v.x, v.y, v.heading, BLOCK_PX.car[0] / zoom, BLOCK_PX.car[1] / zoom, v.carries === 'confirmed' ? SICK : v.carries === 'unwell' ? UNWELL : HEALTHY);
        continue;
      }
      this.place(v.x, v.y, v.heading);
      this.visitorCars.push(this.m, v.carries === 'confirmed' ? SICK : v.carries === 'unwell' ? UNWELL : HEALTHY);
    }
    this.vans.begin(w.scientists.list.length);
    this.vanLights.begin(w.scientists.list.length);
    const siren = sirenColour(performance.now());
    for (const s of w.scientists.list) {
      // Parked at the door while they are inside taking samples.
      if (s.dead || !s.route || counters) continue;
      this.place(s.x, s.y, s.heading);
      this.vans.push(this.m, HEALTHY);
      this.vanLights.push(this.m, siren);
    }
    const visible = counters === null;
    this.vans.end(visible);
    this.vanLights.end(visible);
    this.booths.end(visible);
    this.visitorCars.end(visible);
    for (const f of Object.values(this.fleets)) f.end(visible);
    this.squadCars.end(visible);
    this.helis.end(visible);
    this.rotors.end(visible);
    this.beams.end(visible);
    this.pools.end(visible);
  }

  private place(x: number, y: number, heading: number, lift = 0, scale = SCALE): void {
    this.q.setFromAxisAngle(this.up, -heading);
    this.pos.set(x, lift * SCALE, y);
    this.size.setScalar(scale);
    this.m.compose(this.pos, this.q, this.size);
  }
}

/** The health of who is aboard: known cases red, the unwell green, everyone else white. */
function colourOf(v: Vehicle): Color {
  if (v.confirmed) return SICK;
  if (v.sickAboard || (v.load && v.load.ill.length > 0)) return UNWELL;
  return HEALTHY;
}

/**
 * The siren bar's colour at a moment of the real clock: red and blue alternating. It reads
 * performance.now, never the sim's time, so the game's speed control — at 4x the world runs four
 * times faster — never changes how fast the siren flashes.
 */
function sirenColour(nowMs: number): Color {
  return ((nowMs / SIREN_HALF_PERIOD_MS) | 0) % 2 === 0 ? AMBULANCE_RED : SIREN_BLUE;
}

/** A point `back` metres behind the front of a vehicle along the way it has come, and the heading there. */
function behind(v: Vehicle, back: number): Point & { heading: number } {
  let x = v.x;
  let y = v.y;
  let left = back;
  for (let k = v.at - 1; k >= 0; k--) {
    const p = v.route[k];
    const d = Math.hypot(p.x - x, p.y - y);
    if (d >= left && d > 0) {
      const heading = Math.atan2(y - p.y, x - p.x);
      return { x: x + ((p.x - x) / d) * left, y: y + ((p.y - y) / d) * left, heading };
    }
    left -= d;
    x = p.x;
    y = p.y;
  }
  return { x, y, heading: v.heading };
}
