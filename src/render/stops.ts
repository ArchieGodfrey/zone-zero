import { BoxGeometry, BufferAttribute, type BufferGeometry, Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from '../game/core/world.ts';
import { BUILDING, CELL, ROAD, ROAD_WIDTH } from '../map/grid.ts';
import type { Pt } from '../map/types.ts';

type Part = [size: [number, number, number], at: [number, number, number], rgb: [number, number, number]];

const STEEL: [number, number, number] = [0.55, 0.58, 0.62];
const GLASS: [number, number, number] = [0.45, 0.62, 0.72];
const ROOF: [number, number, number] = [0.22, 0.24, 0.27];
const BLUE: [number, number, number] = [0.25, 0.55, 1];
const SLAB: [number, number, number] = [0.62, 0.6, 0.55];
const WALL: [number, number, number] = [0.72, 0.66, 0.58];

/** A bus shelter: posts, a glass back, a roof and a bench, and the stop's sign on its pole. */
const SHELTER: Part[] = [
  [[0.25, 2.6, 0.25], [-2, 1.3, -0.7], STEEL],
  [[0.25, 2.6, 0.25], [2, 1.3, -0.7], STEEL],
  [[4.2, 2, 0.12], [0, 1.4, -0.75], GLASS],
  [[4.8, 0.2, 1.8], [0, 2.7, 0], ROOF],
  [[3, 0.15, 0.5], [0, 0.55, -0.4], STEEL],
  [[0.15, 3.4, 0.15], [3.2, 1.7, 0.6], STEEL],
  [[0.9, 0.9, 0.1], [3.2, 3.3, 0.6], BLUE],
];

/** A small station where the map has no building for one: platform, canopy, ticket hall and sign. */
const STATION: Part[] = [
  [[22, 0.8, 5], [0, 0.4, 0], SLAB],
  [[14, 0.3, 4], [0, 4.2, 0], ROOF],
  [[0.35, 3.4, 0.35], [-6, 2.5, 1.4], STEEL],
  [[0.35, 3.4, 0.35], [6, 2.5, 1.4], STEEL],
  [[0.35, 3.4, 0.35], [-6, 2.5, -1.4], STEEL],
  [[0.35, 3.4, 0.35], [6, 2.5, -1.4], STEEL],
  [[6, 4, 4], [0, 2, -4.6], WALL],
  [[6.4, 0.4, 4.4], [0, 4.2, -4.6], ROOF],
  [[2, 1.4, 0.15], [0, 3, -2.5], BLUE],
];

/** The way down to an underground line: a stair canopy at the roadside, and its sign. */
const ENTRANCE: Part[] = [
  [[3.2, 0.3, 2.4], [0, 2.4, 0], ROOF],
  [[0.2, 2.4, 0.2], [-1.4, 1.2, -1], STEEL],
  [[0.2, 2.4, 0.2], [1.4, 1.2, -1], STEEL],
  [[3, 1.1, 0.12], [0, 0.55, -1.1], GLASS],
  [[0.15, 3.2, 0.15], [1.9, 1.6, 0.9], STEEL],
  [[1, 1, 0.1], [1.9, 3.3, 0.9], BLUE],
];

function model(parts: Part[]): BufferGeometry {
  const geos = parts.map(([[l, h, w], [x, y, z], [r, g, b]]) => {
    const geo = new BoxGeometry(l, h, w).translate(x, y, z).toNonIndexed();
    const n = geo.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([r, g, b], i * 3);
    geo.setAttribute('color', new BufferAttribute(col, 3));
    return geo;
  });
  return mergeGeometries(geos) ?? geos[0];
}

function onRoad(w: World, x: number, y: number): boolean {
  const c = w.grid.cellAt(x, y);
  return c >= 0 && w.grid.terrain[c] === ROAD;
}

/** Whether a building stands within this many metres of a point. */
function buildingNear(w: World, x: number, y: number, radiusM: number): boolean {
  const g = w.grid;
  const c = g.cellAt(x, y);
  if (c < 0) return false;
  const r = Math.ceil(radiusM / CELL);
  const cx = c % g.w;
  const cy = Math.floor(c / g.w);
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
      if (g.terrain[ny * g.w + nx] >= BUILDING) return true;
    }
  return false;
}

/** The nearest stretch of road or track to a point: its heading, the point on it, and which side the point is on. */
function nearestStretch(lines: { pts: Pt[]; width: number }[], x: number, y: number): { heading: number; fx: number; fy: number; side: number; width: number } | null {
  let best: { heading: number; fx: number; fy: number; side: number; width: number } | null = null;
  let bestD = Infinity;
  for (const l of lines)
    for (let k = 1; k < l.pts.length; k++) {
      const [ax, ay] = l.pts[k - 1];
      const [bx, by] = l.pts[k];
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      if (len2 === 0) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
      const fx = ax + dx * t;
      const fy = ay + dy * t;
      const d = Math.hypot(x - fx, y - fy);
      if (d >= bestD) continue;
      bestD = d;
      // Left of the stretch (as it heads along) is +1.
      const cross = dx * (y - ay) - dy * (x - ax);
      best = { heading: Math.atan2(dy, dx), fx, fy, side: cross >= 0 ? 1 : -1, width: l.width };
    }
  return best;
}

/**
 * A voxel model at every way into the city: a shelter at each bus stop, and a small station where
 * a railway or underground stop has no building of its own on the map. Each stands beside the
 * nearest road (or track), lined up with it.
 */
export function addStops(parent: Object3D, w: World): void {
  const material = new MeshLambertMaterial({ vertexColors: true });
  const shelter = model(SHELTER);
  const station = model(STATION);
  const entrance = model(ENTRANCE);
  const roads = w.map.roads.filter((r) => r.kind !== 'path').map((r) => ({ pts: r.pts, width: ROAD_WIDTH[r.kind] }));
  const rails = (w.map.rails ?? []).map((pts) => ({ pts, width: 4 }));
  for (const l of w.transport.lines) {
    const bus = l.kind === 'bus';
    if (!bus && buildingNear(w, l.stop.x, l.stop.y, 10)) continue;
    // An underground stop is under the street: only its entrance shows, at the roadside.
    const mesh = new Mesh(bus ? shelter : l.kind === 'tube' ? entrance : station, material);
    // Lined up with the road (or, for a railway, the track) it stands beside, set back off it,
    // its open side facing it.
    const along = nearestStretch(l.kind === 'train' && rails.length ? rails : roads, l.stop.x, l.stop.y);
    const scale = bus || l.kind === 'tube' ? 2.2 : 1.6;
    if (along) {
      const n = { x: -Math.sin(along.heading) * along.side, y: Math.cos(along.heading) * along.side };
      const back = along.width / 2 + (l.kind === 'train' ? 2.5 : 1.3) * scale;
      let x = along.fx + n.x * back;
      let y = along.fy + n.y * back;
      // Clear of any road: at a junction the nearest stretch is not the only one.
      for (let k = 0; k < 10 && onRoad(w, x, y); k++) {
        x += n.x * 2;
        y += n.y * 2;
      }
      mesh.position.set(x, 0, y);
      // The model's open side is its local +z, which a turn of -heading points to the left of the stretch.
      mesh.rotation.y = -(along.side > 0 ? along.heading + Math.PI : along.heading);
    } else mesh.position.set(l.stop.x, 0, l.stop.y);
    // A little larger than life, like the vehicles, so it reads from above.
    mesh.scale.setScalar(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}
