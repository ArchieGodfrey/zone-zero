import { boundsOf, pointInPolygon, polygonArea, polygonCentroid } from './geom.ts';
import type { Station, Building, MapData, Poi, PoiKind, Pt, River, Road, RoadKind } from './types.ts';

export const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
// The public servers shed load when busy; a few spaced-out rounds across every mirror usually gets through.
const RETRY_DELAYS_MS = [0, 5_000, 15_000];
export const ATTRIBUTION = '© OpenStreetMap contributors (ODbL)';

const M_PER_DEG_LAT = 111_320;
const POI_NEAREST_M = 30;
const POI_CONTAIN_SEARCH_M = 150;
const INDEX_BUCKET_M = 50;

// Maps, not object literals: OSM tag values are arbitrary strings and must not hit Object.prototype.
const ROAD_KINDS = new Map<string, RoadKind>([
  ...['motorway', 'motorway_link', 'trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link'].map(
    (k) => [k, 'major'] as const,
  ),
  ...['tertiary', 'tertiary_link', 'unclassified', 'residential'].map((k) => [k, 'minor'] as const),
  ...['living_street', 'service', 'pedestrian'].map((k) => [k, 'local'] as const),
  ...['footway', 'path', 'cycleway', 'steps', 'track', 'bridleway'].map((k) => [k, 'path'] as const),
]);

const AMENITY_POI = new Map<string, PoiKind>([
  ['hospital', 'hospital'],
  ['clinic', 'hospital'],
  ['police', 'police'],
  ['fire_station', 'fire'],
  ['school', 'school'],
  ['pharmacy', 'pharmacy'],
  ['place_of_worship', 'community'],
  ['community_centre', 'community'],
  ['townhall', 'community'],
  ['library', 'community'],
  ['fuel', 'fuel'],
]);

const SHOP_POI = new Map<string, PoiKind>([
  ['supermarket', 'supermarket'],
  ['convenience', 'supermarket'],
  ['doityourself', 'hardware'],
  ['hardware', 'hardware'],
  ['trade', 'hardware'],
]);

export interface Area {
  lat: number;
  lon: number;
  /** Side of the square, in metres. */
  size: number;
}

interface LatLon {
  lat: number;
  lon: number;
}

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  lat?: number;
  lon?: number;
  geometry?: LatLon[];
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  tags?: Record<string, string>;
}

interface PoiCandidate {
  kind: PoiKind;
  name?: string;
  x: number;
  y: number;
  area?: Pt[];
}

function projection(area: Area) {
  const half = area.size / 2;
  const mPerDegLon = M_PER_DEG_LAT * Math.cos((area.lat * Math.PI) / 180);
  const bbox = {
    south: area.lat - half / M_PER_DEG_LAT,
    north: area.lat + half / M_PER_DEG_LAT,
    west: area.lon - half / mPerDegLon,
    east: area.lon + half / mPerDegLon,
  };
  const round = (v: number) => Math.round(v * 10) / 10;
  const project = (p: LatLon): Pt => [round((p.lon - bbox.west) * mPerDegLon), round((bbox.north - p.lat) * M_PER_DEG_LAT)];
  return { bbox, project };
}

export function overpassQuery(area: Area): string {
  const { south, west, north, east } = projection(area).bbox;
  return `[out:json][timeout:120][bbox:${south},${west},${north},${east}];
(
  way["highway"];
  way["building"];
  way["natural"="water"];
  way["water"];
  way["waterway"~"^(river|canal|riverbank|dock)$"];
  way["leisure"~"^(park|pitch|garden|playground|common|nature_reserve)$"];
  way["landuse"~"^(grass|recreation_ground|meadow|village_green|cemetery|forest)$"];
  nwr["amenity"~"^(${[...AMENITY_POI.keys()].join('|')})$"];
  nwr["shop"~"^(${[...SHOP_POI.keys()].join('|')})$"];
  way["railway"~"^(rail|light_rail)$"];
  node["railway"~"^(station|halt)$"];
);
out geom;`;
}

export interface FetchOptions {
  headers?: Record<string, string>;
  onRetry?: (attempt: number, waitMs: number) => void;
}

export async function fetchOverpass(area: Area, options: FetchOptions = {}): Promise<OsmElement[]> {
  const body = overpassQuery(area);
  let lastFailure = '';
  for (const [round, delay] of RETRY_DELAYS_MS.entries()) {
    if (delay > 0) {
      options.onRetry?.(round, delay);
      await new Promise((r) => setTimeout(r, delay));
    }
    for (const url of OVERPASS_ENDPOINTS) {
      try {
        const res = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: body }), headers: options.headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { elements?: OsmElement[] };
        if (!json.elements) throw new Error('no elements in response');
        return json.elements;
      } catch (err) {
        lastFailure = `${new URL(url).host}: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
  }
  throw new Error(`The OpenStreetMap servers are too busy right now. Try again in a minute. (${lastFailure})`);
}

const poiKindOf = (tags: Record<string, string>) =>
  AMENITY_POI.get(tags.amenity ?? '') ?? SHOP_POI.get(tags.shop ?? '');

function levelsOf(tags: Record<string, string>): number {
  const levels = Number.parseFloat(tags['building:levels'] ?? '') || Number.parseFloat(tags.height ?? '') / 3 || 2;
  return Math.min(40, Math.max(1, Math.round(levels)));
}

const isClosed = (pts: Pt[]) =>
  pts.length >= 4 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];

export function convertOsm(elements: OsmElement[], area: Area, meta: { id: string; name: string }): MapData {
  const { project } = projection(area);
  const roads: Road[] = [];
  const buildings: Building[] = [];
  const water: Pt[][] = [];
  const rivers: River[] = [];
  const parks: Pt[][] = [];
  const candidates: PoiCandidate[] = [];
  const rails: Pt[][] = [];
  const stations: Station[] = [];

  for (const el of elements) {
    const tags = el.tags ?? {};
    const poi = poiKindOf(tags);
    const name = tags.name?.trim() || undefined;

    if (el.type === 'node' && (tags.railway === 'station' || tags.railway === 'halt')) {
      const c = pointOf(el);
      if (c) {
        const [x, y] = project(c);
        if (x >= 0 && y >= 0 && x <= area.size && y <= area.size) stations.push({ x, y, ...(name ? { name } : {}) });
      }
      continue;
    }
    if (el.type !== 'way' || !el.geometry) {
      const c = pointOf(el);
      if (poi && c) {
        const [x, y] = project(c);
        const area = el.bounds ? boundsArea(el.bounds, project) : undefined;
        candidates.push({ kind: poi, name, x, y, ...(area ? { area } : {}) });
      }
      continue;
    }

    const pts = el.geometry.map(project);
    const closed = isClosed(pts);
    const road = ROAD_KINDS.get(tags.highway ?? '');

    if ((tags.railway === 'rail' || tags.railway === 'light_rail') && tags.tunnel !== 'yes') {
      rails.push(pts);
    } else if (tags.building && closed) {
      buildings.push({ pts, levels: levelsOf(tags), ...(poi ? { poi } : {}), ...(name ? { name } : {}) });
    } else if (poi) {
      const [x, y] = polygonCentroid(pts);
      candidates.push({ kind: poi, name, x, y, ...(closed ? { area: pts } : {}) });
    } else if (road && tags.tunnel !== 'yes' && tags.area !== 'yes') {
      roads.push({ kind: road, pts, ...(name && road !== 'path' ? { name } : {}) });
    } else if (closed && (tags.natural === 'water' || tags.water || tags.waterway === 'riverbank' || tags.waterway === 'dock')) {
      water.push(pts);
    } else if (!closed && (tags.waterway === 'river' || tags.waterway === 'canal')) {
      rivers.push({ width: Number.parseFloat(tags.width ?? '') || (tags.waterway === 'river' ? 18 : 8), pts });
    } else if (closed && (tags.leisure || tags.landuse)) {
      parks.push(pts);
    }
  }

  const pois = attachPois(buildings, candidates).filter(
    (p) => p.x >= 0 && p.y >= 0 && p.x <= area.size && p.y <= area.size,
  );

  return {
    id: meta.id,
    name: meta.name,
    attribution: ATTRIBUTION,
    center: { lat: area.lat, lon: area.lon },
    size: area.size,
    roads,
    buildings,
    water,
    rivers,
    parks,
    pois,
    rails,
    stations,
  };
}

function pointOf(el: OsmElement): LatLon | undefined {
  if (el.lat !== undefined && el.lon !== undefined) return { lat: el.lat, lon: el.lon };
  if (el.bounds) return { lat: (el.bounds.minlat + el.bounds.maxlat) / 2, lon: (el.bounds.minlon + el.bounds.maxlon) / 2 };
  return undefined;
}

function boundsArea(b: NonNullable<OsmElement['bounds']>, project: (p: LatLon) => Pt): Pt[] {
  const nw = project({ lat: b.maxlat, lon: b.minlon });
  const se = project({ lat: b.minlat, lon: b.maxlon });
  return [nw, [se[0], nw[1]], se, [nw[0], se[1]], nw];
}

/** Tags the building each POI sits in, so it can become a shelter; returns the POIs that matched none. */
function attachPois(buildings: Building[], candidates: PoiCandidate[]): Poi[] {
  const index = new BuildingIndex(buildings);
  const unmatched: Poi[] = [];
  const assign = (b: Building, c: PoiCandidate) => {
    b.poi = c.kind;
    if (c.name && !b.name) b.name = c.name;
  };

  for (const c of candidates) {
    if (c.area) {
      // Grounds such as a hospital campus: take the largest untagged building inside them.
      const box = boundsOf(c.area);
      let best: Building | undefined;
      for (const i of index.query(box.minX, box.minY, box.maxX, box.maxY)) {
        const b = buildings[i];
        const [x, y] = index.centroids[i];
        if (!b.poi && pointInPolygon(x, y, c.area) && (!best || polygonArea(b.pts) > polygonArea(best.pts))) best = b;
      }
      if (best) {
        assign(best, c);
        continue;
      }
    }

    const r = POI_CONTAIN_SEARCH_M;
    const containing = index
      .query(c.x - r, c.y - r, c.x + r, c.y + r)
      .find((i) => pointInPolygon(c.x, c.y, buildings[i].pts));
    if (containing !== undefined) {
      if (!buildings[containing].poi) assign(buildings[containing], c);
      continue;
    }

    let nearest: number | undefined;
    let nearestD = POI_NEAREST_M;
    for (const i of index.query(c.x - POI_NEAREST_M, c.y - POI_NEAREST_M, c.x + POI_NEAREST_M, c.y + POI_NEAREST_M)) {
      const [x, y] = index.centroids[i];
      const d = Math.hypot(x - c.x, y - c.y);
      if (!buildings[i].poi && d < nearestD) {
        nearest = i;
        nearestD = d;
      }
    }
    if (nearest !== undefined) assign(buildings[nearest], c);
    else unmatched.push({ kind: c.kind, x: c.x, y: c.y, ...(c.name ? { name: c.name } : {}) });
  }
  return unmatched;
}

class BuildingIndex {
  readonly centroids: Pt[];
  private readonly buckets = new Map<string, number[]>();

  constructor(buildings: Building[]) {
    this.centroids = buildings.map((b) => polygonCentroid(b.pts));
    this.centroids.forEach(([x, y], i) => {
      const key = `${Math.floor(x / INDEX_BUCKET_M)},${Math.floor(y / INDEX_BUCKET_M)}`;
      const bucket = this.buckets.get(key);
      if (bucket) bucket.push(i);
      else this.buckets.set(key, [i]);
    });
  }

  query(minX: number, minY: number, maxX: number, maxY: number): number[] {
    const out: number[] = [];
    // Pad by a bucket: a building's centroid can sit outside the box its outline overlaps.
    for (let by = Math.floor(minY / INDEX_BUCKET_M) - 1; by <= Math.floor(maxY / INDEX_BUCKET_M) + 1; by++) {
      for (let bx = Math.floor(minX / INDEX_BUCKET_M) - 1; bx <= Math.floor(maxX / INDEX_BUCKET_M) + 1; bx++) {
        const bucket = this.buckets.get(`${bx},${by}`);
        if (bucket) out.push(...bucket);
      }
    }
    return out;
  }
}
