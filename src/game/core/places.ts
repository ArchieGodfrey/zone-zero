import { polygonCentroid } from '../../map/geom.ts';
import type { MapData } from '../../map/types.ts';

const BUCKET_M = 50;
const ROAD_SAMPLE_M = 15;
const BUILDING_RANGE_M = 40;
const ROAD_RANGE_M = 60;

interface Place {
  x: number;
  y: number;
  name: string;
}

/** Turns a position into a phrase like "at York Hospital" or "on Micklegate" for event messages. */
export class PlaceIndex {
  private readonly buildings: Place[] = [];
  private readonly roads = new Map<number, Place[]>();

  constructor(map: MapData) {
    for (const b of map.buildings) {
      if (!b.name) continue;
      const [x, y] = polygonCentroid(b.pts);
      this.buildings.push({ x, y, name: b.name });
    }
    for (const r of map.roads) {
      if (!r.name) continue;
      for (let s = 0; s + 1 < r.pts.length; s++) {
        const [ax, ay] = r.pts[s];
        const [bx, by] = r.pts[s + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / ROAD_SAMPLE_M));
        for (let k = 0; k <= steps; k++) {
          this.addRoadPoint({ x: ax + ((bx - ax) * k) / steps, y: ay + ((by - ay) * k) / steps, name: r.name });
        }
      }
    }
  }

  describe(x: number, y: number): string {
    const building = nearest(this.buildings, x, y, BUILDING_RANGE_M);
    if (building) return `at ${building.name}`;
    const candidates: Place[] = [];
    const r = Math.ceil(ROAD_RANGE_M / BUCKET_M);
    const bx = Math.floor(x / BUCKET_M);
    const by = Math.floor(y / BUCKET_M);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) candidates.push(...(this.roads.get(key(bx + dx, by + dy)) ?? []));
    }
    const road = nearest(candidates, x, y, ROAD_RANGE_M);
    return road ? `on ${road.name}` : 'in a quiet backstreet';
  }

  /** The name of the nearest named street within `range` metres, for naming areas. */
  streetNear(x: number, y: number, range: number): string | null {
    const candidates: Place[] = [];
    const r = Math.ceil(range / BUCKET_M);
    const bx = Math.floor(x / BUCKET_M);
    const by = Math.floor(y / BUCKET_M);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) candidates.push(...(this.roads.get(key(bx + dx, by + dy)) ?? []));
    }
    return nearest(candidates, x, y, range)?.name ?? null;
  }

  private addRoadPoint(p: Place): void {
    const k = key(Math.floor(p.x / BUCKET_M), Math.floor(p.y / BUCKET_M));
    const bucket = this.roads.get(k);
    if (bucket) bucket.push(p);
    else this.roads.set(k, [p]);
  }
}

const key = (bx: number, by: number) => (bx + 32768) * 65536 + (by + 32768);

function nearest(places: Place[], x: number, y: number, range: number): Place | undefined {
  let best: Place | undefined;
  let bestD = range;
  for (const p of places) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}
