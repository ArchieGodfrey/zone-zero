import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial, ShapeUtils, Vector2, type Object3D, type Raycaster } from 'three';
import { polygonCentroid } from '../map/geom.ts';
import type { Pt } from '../map/types.ts';
import { directiveAtCell } from '../sim/directives.ts';
import { headcount } from '../sim/shelters.ts';
import type { Home, Shelter, World } from '../sim/world.ts';
import { HOME_TINT, MATERIALS, POI_COLOR, shade } from './palette.ts';
import { openRing } from './sketch.ts';

export const METRES_PER_LEVEL = 3.2;
export const MAX_LEVELS = 14;
const FLASH_MS = 250;
const ATTACK_FLASH_S = 1.5;
const REFRESH_MS = 120;
/** How much of a shelter's identifying colour shows in its walls. */
const SHELTER_WALL_TINT = 0.3;
const HQ_TINT = 0xffe0a0;
/** Buildings the dead will break into on their route pulse faintly red. */
const THREAT_TINT = 0xff2a2a;
const THREAT_MIX = 0.6;
const THREAT_PULSE_MS = 260;
const MEMORY_TINT = 0x7d8aa3;
/** Lit windows outshine the dark streets: occupied homes are boosted by up to this at night. */
const LAMPLIGHT_BOOST = 1.6;
/** OSM often maps a public building over the homes it contains; shelters stand a little taller so their roofs win. */
const SHELTER_LIFT_M = 0.2;

type Kind = 'home' | 'shelter';

interface Entry {
  kind: Kind;
  id: number;
  ring: Pt[];
  height: number;
  first: number;
  count: number;
  /** Packed rgb of the current tint, to skip rewriting unchanged buildings. */
  tint: number;
  boost: number;
  /** Knocked down to rubble. */
  flat?: boolean;
}

const RUBBLE_M = 0.4;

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
  private refreshedAt = -Infinity;

  constructor(parent: Object3D, w: World) {
    const positions: number[] = [];
    const normals: number[] = [];
    const base: number[] = [];
    const add = (kind: Kind, id: number, pts: Pt[], levels: number, roof: number, wall: number) => {
      const ring = ccw(openRing(pts));
      if (ring.length < 3) return;
      const height = Math.min(levels, MAX_LEVELS) * METRES_PER_LEVEL + (kind === 'shelter' ? SHELTER_LIFT_M : 0);
      const first = positions.length / 3;
      extrude(ring, height, roof, wall, positions, normals, base);
      const index = this.entries.length;
      this.entries.push({ kind, id, ring, height, first, count: positions.length / 3 - first, tint: -1, boost: -1 });
      (kind === 'home' ? this.homeIndex : this.shelterIndex)[id] = index;
    };
    for (const h of w.homes) add('home', h.id, h.pts, h.levels, pickRoof(h.id), pickWall(h.id));
    for (const s of w.shelters) {
      const c = POI_COLOR[s.kind];
      add('shelter', s.id, s.pts, s.levels, shade(c, 0.95), mix(pickWall(s.id + 7), c, SHELTER_WALL_TINT));
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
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
  }

  sync(w: World, now: number, selected: { kind: Kind; id: number } | null, threatened: { homes: Set<number>; shelters: Set<number> }): void {
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const flash = Math.floor(now / FLASH_MS) % 2 === 0;
    const pulse = 0.5 + 0.5 * Math.sin(now / THREAT_PULSE_MS);
    const hq = w.hqBuilding;
    let changed = false;
    for (const e of this.entries) {
      let tint: number;
      let boost = 1;
      if (e.kind === 'home') {
        const h = w.homes[e.id];
        if (h.demolished && !e.flat) this.flatten(e);
        tint = homeTint(w, h, flash);
        if (lampLit(w, h)) {
          // Lit windows show from anywhere in a district you know, not only where someone watches.
          tint = mix(tint, multiply(tint, HOME_TINT.lamplight), w.dark);
          boost = 1 + (LAMPLIGHT_BOOST - 1) * w.dark;
          if (!w.visible[h.cell]) tint = dim(tint, 0.85);
        } else {
          tint = remember(w, h.cell, tint);
        }
      } else {
        const s = w.shelters[e.id];
        tint = remember(w, w.grid.cellAt(s.x, s.y), shelterTint(w, s, flash));
        if (s.floodlights && w.dark > 0.2) boost = 1 + 0.5 * w.dark;
      }
      if ((e.kind === 'home' ? threatened.homes : threatened.shelters).has(e.id)) tint = mix(tint, THREAT_TINT, THREAT_MIX * pulse);
      if (hq && hq.kind === e.kind && hq.id === e.id) tint = mix(tint, HQ_TINT, e.kind === 'home' ? 0.5 : 0.35);
      if (selected && selected.kind === e.kind && selected.id === e.id) boost *= 1.25;
      if (tint === e.tint && boost === e.boost) continue;
      e.tint = tint;
      e.boost = boost;
      this.paint(e);
      changed = true;
    }
    if (changed) this.colours.needsUpdate = true;
  }

  /** Squashes a building down to a low heap of rubble. */
  private flatten(e: Entry): void {
    e.flat = true;
    e.height = RUBBLE_M;
    const position = this.mesh.geometry.getAttribute('position') as BufferAttribute;
    for (let v = e.first; v < e.first + e.count; v++) position.setY(v, Math.min(position.getY(v), RUBBLE_M));
    position.needsUpdate = true;
    this.mesh.geometry.computeBoundingSphere();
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
    for (let v = e.first; v < e.first + e.count; v++) {
      const o = v * 3;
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

/** Watched buildings show as they are; remembered ones fade to a cool grey memory; unknown ones barely show. */
function remember(w: World, cell: number, tint: number): number {
  if (cell < 0 || !w.explored[cell]) return dim(tint, 0.12);
  if (!w.visible[cell]) return dim(mix(tint, MEMORY_TINT, 0.6), 0.55);
  return tint;
}

function lampLit(w: World, h: Home): boolean {
  return w.dark >= 0.15 && (w.visible[h.cell] === 1 || w.knownCells[h.cell] === 1) && h.active && !h.breached && h.residents + h.incubating.length > 0;
}

function dim(color: number, factor: number): number {
  return shade(color, Math.min(1, factor));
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

function multiply(a: number, b: number): number {
  const ch = (c: number, s: number) => (c >> s) & 0xff;
  const m = (s: number) => Math.round((ch(a, s) * ch(b, s)) / 255);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

function homeTint(w: World, h: Home, flash: boolean): number {
  if (!h.active) return HOME_TINT.outside;
  // What you can't see, you only know from memory: no live damage or occupancy.
  if (!w.visible[h.cell]) return h.breached && w.explored[h.cell] ? HOME_TINT.breached : HOME_TINT.occupied;
  if (h.breached) return HOME_TINT.breached;
  if (w.t - h.lastAttackedAt < ATTACK_FLASH_S && flash) return HOME_TINT.attacked;
  if (h.residents + h.incubating.length === 0) return HOME_TINT.empty;
  const d = directiveAtCell(w, h.cell);
  return d === 'shelter' ? HOME_TINT.shelter : d === 'evacuate' ? HOME_TINT.evacuate : HOME_TINT.occupied;
}

function shelterTint(w: World, s: Shelter, flash: boolean): number {
  if (!s.active) return 0x555a63;
  if (s.overrun) return 0x777777;
  if (w.t - s.lastAttackedAt < ATTACK_FLASH_S && flash) return 0xff8080;
  return headcount(s) > 0 || !s.accepting ? 0xffffff : 0xd0d0d0;
}
