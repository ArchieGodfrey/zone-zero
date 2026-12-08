import { BoxGeometry, BufferAttribute, type BufferGeometry, Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from '../game/core/world.ts';
import { BUILDING, CELL } from '../map/grid.ts';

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

/**
 * A voxel model at every way into the city: a shelter at each bus stop, and a small station where
 * a railway or underground stop has no building of its own on the map. Turned to face along the
 * last stretch of its route.
 */
export function addStops(parent: Object3D, w: World): void {
  const material = new MeshLambertMaterial({ vertexColors: true });
  const shelter = model(SHELTER);
  const station = model(STATION);
  for (const l of w.transport.lines) {
    const bus = l.kind === 'bus';
    if (!bus && buildingNear(w, l.stop.x, l.stop.y, 10)) continue;
    const mesh = new Mesh(bus ? shelter : station, material);
    const r = l.route;
    const from = r.length > 1 ? r[r.length - 2] : null;
    // Lined up with the road or track coming in, set back beside it.
    const heading = from ? Math.atan2(l.stop.y - from.y, l.stop.x - from.x) : 0;
    const side = bus ? 7 : 0;
    mesh.position.set(l.stop.x - Math.sin(heading) * side, 0, l.stop.y + Math.cos(heading) * side);
    mesh.rotation.y = -heading;
    // A little larger than life, like the vehicles, so it reads from above.
    mesh.scale.setScalar(bus ? 2.2 : 1.6);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}
