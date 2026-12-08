import { isKnownCase } from '../game/features/city/queries.ts';
import { isTestCentre } from '../game/features/testing/queries.ts';
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, Quaternion, ShapeUtils, Vector2, Vector3, type Object3D, type Raycaster } from 'three';
import { polygonCentroid } from '../map/geom.ts';
import type { Pt } from '../map/types.ts';
import type { Home, Shelter } from '../game/features/city/types.ts';
import type { World } from '../game/core/world.ts';
import { HOME_TINT, MATERIALS, PAINT_SHARE, PAINTED, POI_COLOR, shade } from './palette.ts';
import { openRing } from './sketch.ts';

export const METRES_PER_LEVEL = 3.2;
export const MAX_LEVELS = 14;
const REFRESH_MS = 120;
/** How much of a shelter's identifying colour shows in its walls. */
const SHELTER_WALL_TINT = 0.3;
/** OSM often maps a public building over the homes it contains; shelters stand a little taller so their roofs win. */
const SHELTER_LIFT_M = 0.2;
/** A wrecked home: its footprint knocked down to this, under the rubble. */
const RUBBLE_FLOOR_M = 0.35;
const RUBBLE_DUST = 0x5b554f;

export type Kind = 'home' | 'shelter';
type EntryKind = Kind | 'scenery';

interface Entry {
  kind: EntryKind;
  id: number;
  ring: Pt[];
  height: number;
  first: number;
  count: number;
  /** Packed rgb of the current tint, to skip rewriting unchanged buildings. */
  tint: number;
  boost: number;
  roof: number;
  wall: number;
  wrecked: boolean;
}

/** Every building, extruded by its levels into one lit mesh. State shows as a per-building tint. */
export class Buildings {
  readonly mesh: Mesh;
  private readonly entries: Entry[] = [];
  private readonly homeIndex: number[] = [];
  private readonly shelterIndex: number[] = [];
  /** Building index of every triangle, for picking. */
  private readonly triangleOwner: Uint32Array;
  private readonly base: Float32Array;
  private readonly colours: BufferAttribute;
  private readonly positions: BufferAttribute;
  private readonly rubble: Rubble;
  private refreshedAt = -Infinity;

  constructor(parent: Object3D, w: World) {
    const positions: number[] = [];
    const normals: number[] = [];
    const base: number[] = [];
    const add = (kind: EntryKind, id: number, pts: Pt[], levels: number, roof: number, wall: number) => {
      const ring = ccw(openRing(pts));
      if (ring.length < 3) return;
      const height = Math.min(levels, MAX_LEVELS) * METRES_PER_LEVEL + (kind === 'shelter' ? SHELTER_LIFT_M : 0);
      const first = positions.length / 3;
      extrude(ring, height, roof, wall, positions, normals, base);
      const index = this.entries.length;
      this.entries.push({ kind, id, ring, height, first, count: positions.length / 3 - first, tint: -1, boost: -1, roof, wall, wrecked: false });
      if (kind !== 'scenery') (kind === 'home' ? this.homeIndex : this.shelterIndex)[id] = index;
    };
    for (const h of w.city.homes) add('home', h.id, h.pts, h.levels, pickRoof(h.id), pickWall(h.id));
    w.city.scenery.forEach((b, k) => add('scenery', k, b.pts, b.levels, pickRoof(k + 50021), pickWall(k + 50021)));
    for (const s of w.city.shelters) {
      const c = POI_COLOR[s.kind];
      add('shelter', s.id, s.pts, s.levels, shade(c, 0.95), mix(pickWall(s.id + 7), c, SHELTER_WALL_TINT));
    }

    const geometry = new BufferGeometry();
    this.positions = new BufferAttribute(new Float32Array(positions), 3);
    geometry.setAttribute('position', this.positions);
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    this.base = new Float32Array(base);
    this.colours = new BufferAttribute(new Float32Array(base), 3);
    geometry.setAttribute('color', this.colours);
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();

    this.triangleOwner = new Uint32Array(positions.length / 9);
    this.entries.forEach((e, i) => this.triangleOwner.fill(i, e.first / 3, (e.first + e.count) / 3));

    this.mesh = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
    this.rubble = new Rubble(parent);
  }

  sync(w: World, now: number, selected: { kind: Kind; id: number } | null, hospitals = false): void {
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    let changed = false;
    let moved = false;
    for (const e of this.entries) {
      if (e.kind === 'scenery') continue;
      if (!e.wrecked && e.kind === 'home' && w.city.homes[e.id].breached) {
        this.knockDown(e);
        moved = true;
      }
      const tint = isTestCentre(w, e.kind, e.id) ? HOME_TINT.testCentre : e.kind === 'home' ? homeTint(w.city.homes[e.id]) : shelterTint(w, w.city.shelters[e.id], hospitals);
      const boost = selected && selected.kind === e.kind && selected.id === e.id ? 1.3 : 1;
      if (tint === e.tint && boost === e.boost) continue;
      e.tint = tint;
      e.boost = boost;
      this.paint(e);
      changed = true;
    }
    if (changed) this.colours.needsUpdate = true;
    if (moved) this.positions.needsUpdate = true;
  }

  /** Brings a home down to a low floor of dust, with its rubble heaped inside the walls it had. */
  private knockDown(e: Entry): void {
    e.wrecked = true;
    e.tint = -1;
    const pos = this.positions.array as Float32Array;
    const [r, g, b] = rgb(RUBBLE_DUST);
    for (let v = e.first; v < e.first + e.count; v++) {
      const o = v * 3;
      pos[o + 1] = Math.min(pos[o + 1], RUBBLE_FLOOR_M);
      this.base[o] = r * (0.8 + 0.2 * this.base[o]);
      this.base[o + 1] = g * (0.8 + 0.2 * this.base[o + 1]);
      this.base[o + 2] = b * (0.8 + 0.2 * this.base[o + 2]);
    }
    this.rubble.heap(e.id, e.ring, e.height, e.roof, e.wall);
  }

  /** The building under a ray, nearest first, among those the filter accepts. */
  pick(ray: Raycaster, kind: Kind, usable: (id: number) => boolean): number | undefined {
    for (const hit of ray.intersectObject(this.mesh, false)) {
      if (hit.faceIndex === undefined || hit.faceIndex === null) continue;
      const e = this.entries[this.triangleOwner[hit.faceIndex]];
      if (e.kind === kind && usable(e.id)) return e.id;
      // A different building is in front: whatever is behind it is hidden.
      return undefined;
    }
    return undefined;
  }

  footprint(kind: Kind, id: number): { ring: Pt[]; height: number } | undefined {
    const i = (kind === 'home' ? this.homeIndex : this.shelterIndex)[id];
    const e = i === undefined ? undefined : this.entries[i];
    return e && { ring: e.ring, height: e.height };
  }

  heightOf(kind: Kind, id: number): number {
    return this.footprint(kind, id)?.height ?? 0;
  }

  private paint(e: Entry): void {
    const r = (((e.tint >> 16) & 0xff) / 255) * e.boost;
    const g = (((e.tint >> 8) & 0xff) / 255) * e.boost;
    const b = ((e.tint & 0xff) / 255) * e.boost;
    const out = this.colours.array as Float32Array;
    const painted = PAINTED.has(e.tint);
    for (let v = e.first; v < e.first + e.count; v++) {
      const o = v * 3;
      if (painted) {
        // Keep a little of the walls' light and shade so it still reads as a building.
        out[o] = (this.base[o] * (1 - PAINT_SHARE) + r * PAINT_SHARE) * e.boost;
        out[o + 1] = (this.base[o + 1] * (1 - PAINT_SHARE) + g * PAINT_SHARE) * e.boost;
        out[o + 2] = (this.base[o + 2] * (1 - PAINT_SHARE) + b * PAINT_SHARE) * e.boost;
        continue;
      }
      out[o] = this.base[o] * r;
      out[o + 1] = this.base[o + 1] * g;
      out[o + 2] = this.base[o + 2] * b;
    }
  }
}

/** Walls then a flat roof, as plain triangles with flat normals. */
function extrude(ring: Pt[], height: number, roof: number, wall: number, positions: number[], normals: number[], colours: number[]): void {
  const [wr, wg, wb] = rgb(wall);
  const [rr, rg, rb] = rgb(roof);
  const push = (x: number, y: number, z: number, nx: number, nz: number, ny: number, r: number, g: number, b: number) => {
    positions.push(x, z, y);
    normals.push(nx, ny, nz);
    colours.push(r, g, b);
  };
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    // Counter-clockwise seen from above, the outside is to the right of travel.
    const nx = -(y1 - y0) / len;
    const nz = (x1 - x0) / len;
    const corner = (x: number, y: number, z: number) => push(x, y, z, nx, nz, 0, wr, wg, wb);
    corner(x0, y0, 0);
    corner(x1, y1, 0);
    corner(x1, y1, height);
    corner(x0, y0, 0);
    corner(x1, y1, height);
    corner(x0, y0, height);
  }
  const contour = ring.map(([x, y]) => new Vector2(x, y));
  for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
    const [ax, ay] = ring[a];
    const [bx, by] = ring[b];
    const [cx, cy] = ring[c];
    // Roofs must wind counter-clockwise from above to face up.
    const order = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0 ? [a, b, c] : [a, c, b];
    for (const k of order) push(ring[k][0], ring[k][1], height, 0, 0, 1, rr, rg, rb);
  }
}

/** Orients a footprint so walls face outwards (and front faces are counter-clockwise from above). */
function ccw(ring: Pt[]): Pt[] {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[(i + 1) % ring.length];
    area += x0 * y1 - x1 * y0;
  }
  // With y pointing south, a negative signed area is counter-clockwise as seen from above.
  return area > 0 ? [...ring].reverse() : ring;
}

function rgb(c: number): [number, number, number] {
  return [((c >> 16) & 0xff) / 255, ((c >> 8) & 0xff) / 255, (c & 0xff) / 255];
}

export function buildingCentre(ring: Pt[]): Pt {
  return polygonCentroid(ring);
}

const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  return Math.imul(h, 0xc2b2ae35) >>> 0;
};

const pickRoof = (id: number) => MATERIALS.roofs[hash(id) % MATERIALS.roofs.length];
const pickWall = (id: number) => MATERIALS.walls[hash(id * 31 + 1) % MATERIALS.walls.length];

export function mix(a: number, b: number, t: number): number {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const lerp = (s: number) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (lerp(16) << 16) | (lerp(8) << 8) | lerp(0);
}


function homeTint(h: Home): number {
  if (h.breached) return HOME_TINT.occupied;
  if (isKnownCase(h)) return HOME_TINT.sick;
  if (h.ill.length > 0 || h.suspect > 0) return HOME_TINT.unwell;
  if (h.residents + h.infected === 0) return HOME_TINT.empty;
  return HOME_TINT.occupied;
}

function shelterTint(w: World, s: Shelter, hospitals: boolean): number {
  if (s.overrun) return 0x777777;
  if (hospitals && s.kind === 'hospital' && !w.cure.labs.includes(s.id)) return HOME_TINT.hospital;
  return s.occupants + s.infected > 0 ? 0xffffff : 0xd0d0d0;
}

const RUBBLE_START = 1024;

/**
 * The ruins of wrecked homes, as one set of blocks: stubs of wall still standing along the old
 * footprint, and broken masonry and roof heaped inside it.
 */
class Rubble {
  private mesh: InstancedMesh;
  private used = 0;
  private capacity = RUBBLE_START;
  private readonly parent: Object3D;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler();
  private readonly c = new Color();

  constructor(parent: Object3D) {
    this.parent = parent;
    this.mesh = this.make(RUBBLE_START);
  }

  heap(id: number, ring: Pt[], height: number, roof: number, wall: number): void {
    let seed = hash(id * 7919 + 13);
    const rand = () => {
      seed = hash(seed + 1);
      return seed / 0xffffffff;
    };
    const low = Math.max(1.2, Math.min(height, 6));
    // Stubs of the walls: a few broken lengths along each side, standing at different heights.
    for (let i = 0; i < ring.length; i++) {
      const [x0, y0] = ring[i];
      const [x1, y1] = ring[(i + 1) % ring.length];
      const len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.8) continue;
      const pieces = Math.min(3, 1 + Math.floor(len / 6));
      for (let k = 0; k < pieces; k++) {
        if (rand() < 0.3) continue;
        const a = (k + 0.15 + rand() * 0.2) / pieces;
        const span = (len / pieces) * (0.35 + rand() * 0.45);
        const mx = x0 + (x1 - x0) * (a + span / len / 2);
        const my = y0 + (y1 - y0) * (a + span / len / 2);
        const h = low * (0.25 + rand() * 0.55);
        this.block(mx, my, span, 0.45, h, Math.atan2(y1 - y0, x1 - x0), (rand() - 0.5) * 0.15, wall, 0.75 + rand() * 0.25);
      }
    }
    // Heaped inside: broken masonry and roof, more of it the bigger the home was.
    const xs = ring.map((p) => p[0]);
    const ys = ring.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const area = Math.abs(ShapeUtils.area(ring.map(([x, y]) => new Vector2(x, y))));
    const chunks = Math.max(8, Math.min(90, Math.round(area / 3)));
    for (let k = 0, tries = 0; k < chunks && tries < chunks * 6; tries++) {
      const x = minX + rand() * (maxX - minX);
      const y = minY + rand() * (maxY - minY);
      if (!inside(ring, x, y)) continue;
      k++;
      const size = 0.7 + rand() * 2.2;
      const fromRoof = rand() < 0.35;
      this.block(x, y, size, size * (0.5 + rand() * 0.6), 0.3 + rand() * low * 0.35, rand() * Math.PI, (rand() - 0.5) * 0.7, fromRoof ? roof : wall, 0.6 + rand() * 0.35);
    }
  }

  private block(x: number, y: number, length: number, depth: number, height: number, yaw: number, tilt: number, colour: number, dim: number): void {
    if (this.used >= this.capacity) this.grow();
    this.e.set(tilt, -yaw, tilt * 0.5, 'YXZ');
    this.q.setFromEuler(this.e);
    this.m.compose(new Vector3(x, height / 2, y), this.q, new Vector3(length, height, depth));
    this.mesh.setMatrixAt(this.used, this.m);
    this.mesh.setColorAt(this.used, this.c.set(colour).multiplyScalar(dim));
    this.used++;
    this.mesh.count = Math.max(this.used, 1);
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private grow(): void {
    const old = this.mesh;
    this.capacity *= 2;
    const next = this.make(this.capacity);
    for (let i = 0; i < this.used; i++) {
      old.getMatrixAt(i, this.m);
      next.setMatrixAt(i, this.m);
      old.getColorAt(i, this.c);
      next.setColorAt(i, this.c);
    }
    this.parent.remove(old);
    old.dispose();
    this.mesh = next;
  }

  private make(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), capacity);
    mesh.setColorAt(0, this.c.set(RUBBLE_DUST));
    mesh.count = Math.max(this.used, 1);
    if (this.used === 0) {
      // Nothing to show yet: one block, out of sight below the ground.
      mesh.setMatrixAt(0, this.m.makeScale(0.001, 0.001, 0.001).setPosition(0, -10, 0));
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.parent.add(mesh);
    return mesh;
  }
}

function inside(ring: Pt[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
