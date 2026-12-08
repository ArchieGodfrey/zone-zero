import { CELL } from '../../../map/grid.ts';
import type { Pt } from '../../../map/types.ts';
import { MinHeap } from '../../core/flowfield.ts';
import { findPath } from '../../core/pathfind.ts';
import { keepLeft } from '../../core/roadgraph.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { TRANSPORT } from './config.ts';
import type { Line } from './types.ts';

const STATION_ON_RAIL_M = 80;
/** A station further than this from any district is left out. */
const STATION_REACH_M = 300;
const SAME_STATION_M = 200;
const EDGE_M = 120;
/** A train runs at least this far on the map before its stop. */
const MIN_RUN_M = 250;

/** The ways into the city: railways to its stations, underground stations, and enough bus routes in from the edge to make up the rest. */
export function findLines(w: World): Line[] {
  const lines: Line[] = [];
  const rails = railGraph(w.map.rails ?? []);
  for (const s of stations(w)) {
    const district = districtNear(w, s);
    if (district < 0) continue;
    const route = rails ? railIn(w, rails, s) : null;
    const name = !s.name ? `${w.city.districts[district].name} station` : route && !/station$/i.test(s.name) ? `${s.name} station` : s.name;
    if (route) lines.push({ kind: 'train', name, route, stop: route[route.length - 1], district });
    else lines.push({ kind: 'tube', name, route: [], stop: { x: s.x, y: s.y }, district });
  }
  const served = new Set(lines.map((l) => l.district));
  const byPeople = [...w.city.districts]
    .filter((d) => !served.has(d.id))
    .sort((a, b) => w.city.homes.filter((h) => h.district === b.id).length - w.city.homes.filter((h) => h.district === a.id).length);
  for (const d of byPeople) {
    if (lines.length >= TRANSPORT.arrivals.minLines) break;
    const bus = busIn(w, d.id);
    if (bus) lines.push(bus);
  }
  return lines;
}

function stations(w: World): { x: number; y: number; name?: string }[] {
  const out: { x: number; y: number; name?: string }[] = [];
  for (const s of w.map.stations ?? []) {
    if (s.x < 0 || s.y < 0 || s.x > w.map.size || s.y > w.map.size) continue;
    const near = (o: Point) => Math.hypot(o.x - s.x, o.y - s.y);
    if (out.some((o) => near(o) < SAME_STATION_M / 4 || (s.name && o.name === s.name && near(o) < SAME_STATION_M))) continue;
    out.push(s);
  }
  return out;
}

/** The district nearest a point: a station out in the haze at the map's edge serves the nearest one in play. */
function districtNear(w: World, p: Point): number {
  const { grid } = w;
  const cx = Math.max(0, Math.min(grid.w - 1, Math.floor(p.x / CELL)));
  const cy = Math.max(0, Math.min(grid.h - 1, Math.floor(p.y / CELL)));
  for (let r = 0; r <= STATION_REACH_M / CELL; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
        const k = w.city.districtOf[y * grid.w + x];
        if (k >= 0) return k;
      }
    }
  }
  return -1;
}

const edgeDistance = (w: World, p: Point) => Math.min(p.x, p.y, w.map.size - p.x, w.map.size - p.y);

interface RailGraph {
  pts: Point[];
  next: { to: number; m: number }[][];
}

function railGraph(rails: Pt[][]): RailGraph | null {
  if (rails.length === 0) return null;
  const index = new Map<string, number>();
  const g: RailGraph = { pts: [], next: [] };
  const node = ([x, y]: Pt) => {
    const key = `${x.toFixed(1)},${y.toFixed(1)}`;
    let i = index.get(key);
    if (i === undefined) {
      i = g.pts.length;
      index.set(key, i);
      g.pts.push({ x, y });
      g.next.push([]);
    }
    return i;
  };
  for (const line of rails) {
    for (let k = 1; k < line.length; k++) {
      const a = node(line[k - 1]);
      const b = node(line[k]);
      if (a === b) continue;
      const m = Math.hypot(g.pts[a].x - g.pts[b].x, g.pts[a].y - g.pts[b].y);
      g.next[a].push({ to: b, m });
      g.next[b].push({ to: a, m });
    }
  }
  return g;
}

/** The railway into a station from the edge of the map (or a tunnel mouth), or null if no track runs to it. */
function railIn(w: World, g: RailGraph, s: Point): Point[] | null {
  let start = -1;
  let best = STATION_ON_RAIL_M;
  g.pts.forEach((p, i) => {
    const d = Math.hypot(p.x - s.x, p.y - s.y);
    if (d < best) {
      best = d;
      start = i;
    }
  });
  if (start < 0) return null;
  const dist = new Float64Array(g.pts.length).fill(Infinity);
  const came = new Int32Array(g.pts.length).fill(-1);
  dist[start] = 0;
  const heap = new MinHeap();
  const SCALE = 1e6;
  heap.push(start);
  let out = -1;
  let farthest = start;
  while (heap.size > 0) {
    const key = heap.pop();
    const u = key % SCALE;
    const du = Math.floor(key / SCALE) / 10;
    if (du > dist[u] + 0.1) continue;
    if (dist[u] > dist[farthest]) farthest = u;
    if (edgeDistance(w, g.pts[u]) < 10 && dist[u] >= MIN_RUN_M) {
      out = u;
      break;
    }
    for (const e of g.next[u]) {
      const nd = dist[u] + e.m;
      if (nd >= dist[e.to]) continue;
      dist[e.to] = nd;
      came[e.to] = u;
      heap.push(Math.round(nd * 10) * SCALE + e.to);
    }
  }
  // Track that never reaches the edge runs into a tunnel: trains come out of its far mouth.
  if (out < 0 && dist[farthest] >= MIN_RUN_M) out = farthest;
  if (out < 0) return null;
  const route: Point[] = [];
  for (let i = out; i >= 0; i = came[i]) route.push(g.pts[i]);
  return route.length >= 2 ? route : null;
}


/** A bus route in along the main roads from the nearest edge of the map to a district's middle. */
function busIn(w: World, district: number): Line | null {
  const d = w.city.districts[district];
  const hub = w.grid.nearestOpen(w.grid.cellAt(d.x, d.y), 15);
  if (hub < 0) return null;
  let entry = null as Point | null;
  let bestD = Infinity;
  for (const kind of ['major', 'minor', 'local'] as const) {
    for (const r of w.map.roads) {
      if (r.kind !== kind) continue;
      for (const [x, y] of [r.pts[0], r.pts[r.pts.length - 1]]) {
        const p = { x: Math.max(1, Math.min(w.map.size - 1, x)), y: Math.max(1, Math.min(w.map.size - 1, y)) };
        if (edgeDistance(w, p) > EDGE_M / 4) continue;
        const dd = Math.hypot(p.x - d.x, p.y - d.y);
        if (dd < bestD) {
          bestD = dd;
          entry = p;
        }
      }
    }
    if (entry) break;
  }
  if (!entry) return null;
  const road = w.roads.route(entry, d);
  let route: Point[];
  if (road && road.length >= 2) route = keepLeft(road);
  else {
    const from = w.grid.nearestOpen(w.grid.cellAt(entry.x, entry.y), 15);
    const cells = from >= 0 ? findPath(w.grid, from, hub, false) : null;
    if (!cells || cells.length < 2) return null;
    route = [from, ...cells].map((c) => ({ x: w.grid.centreX(c), y: w.grid.centreY(c) }));
  }
  return { kind: 'bus', name: `${d.name} bus stop`, route, stop: route[route.length - 1], district };
}
