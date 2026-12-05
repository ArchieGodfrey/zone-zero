import { scenarioById } from './scenarios.ts';
import { cacheGet, cacheSet } from './cache.ts';
import { DAILY_SIZE_M, dailyChallenge, dailyMapPath, todayIso } from './daily.ts';
import { geocode } from './geocode.ts';
import { convertOsm, fetchOverpass, type Area } from './osm.ts';
import type { MapData } from './types.ts';

export const MILE_OPTIONS = [0.25, 0.5, 0.75, 1] as const;
export const DEFAULT_MILES = 0.5;

/** Best-score key for a scenario (dailies use their date). */
export const scenarioKey = (id: string) => `scenario:${id}`;
const METRES_PER_MILE = 1609.34;

export type MapSpec =
  | { kind: 'bundled'; id: string }
  | { kind: 'daily'; date: string }
  | { kind: 'search'; query: string; miles: number };

export interface LoadedMap {
  map: MapData;
  seed: number;
  title: string;
  /** Set for daily runs and scenarios, which have a fixed seed; keys the best-score record. */
  dailyKey?: string;
}

export function specFromParams(params: URLSearchParams): MapSpec | null {
  const bundled = params.get('map');
  if (bundled) return { kind: 'bundled', id: bundled };
  if (params.has('daily')) return { kind: 'daily', date: params.get('daily') || todayIso() };
  const query = params.get('q');
  if (query) return { kind: 'search', query, miles: clampMiles(Number(params.get('miles'))) };
  return null;
}

export function paramsFor(spec: MapSpec): URLSearchParams {
  switch (spec.kind) {
    case 'bundled':
      return new URLSearchParams({ map: spec.id });
    case 'daily':
      return new URLSearchParams({ daily: spec.date });
    case 'search':
      return new URLSearchParams({ q: spec.query, miles: String(spec.miles) });
  }
}

function clampMiles(miles: number): number {
  return MILE_OPTIONS.reduce((best, m) => (Math.abs(m - miles) < Math.abs(best - miles) ? m : best), DEFAULT_MILES);
}

/** The mile range is the radius of the final zone, so the map's side is twice it. */
export function sizeForMiles(miles: number): number {
  return Math.round((miles * METRES_PER_MILE * 2) / 100) * 100;
}

export async function loadMap(spec: MapSpec, seedParam: number | null, onStatus: (text: string) => void): Promise<LoadedMap> {
  const randomSeed = () => seedParam ?? Math.floor(Math.random() * 1e9);

  if (spec.kind === 'bundled') {
    onStatus('Loading map…');
    const res = await fetch(`maps/${encodeURIComponent(spec.id)}.json`);
    if (!res.ok) throw new Error(`No bundled map called "${spec.id}"`);
    const map = (await res.json()) as MapData;
    const scenario = scenarioById(spec.id);
    if (scenario) return { map, seed: seedParam ?? scenario.seed, title: `${scenario.title} · ${scenario.place}`, dailyKey: scenarioKey(scenario.id) };
    return { map, seed: randomSeed(), title: map.name };
  }

  if (spec.kind === 'daily') {
    const daily = dailyChallenge(spec.date);
    // A scheduled build publishes each day's map; download it live only if that's missing.
    const prebuilt = await fetch(dailyMapPath(spec.date))
      .then((r) => (r.ok ? (r.json() as Promise<MapData>) : null))
      .catch(() => null);
    const area = { lat: daily.city.lat, lon: daily.city.lon, size: DAILY_SIZE_M };
    const map = prebuilt ?? (await fetchArea(area, { id: `daily-${spec.date}`, name: daily.city.name }, onStatus));
    return { map, seed: seedParam ?? daily.seed, title: `Daily · ${daily.city.name}`, dailyKey: spec.date };
  }

  onStatus(`Looking up "${spec.query}"…`);
  const place = await geocode(spec.query);
  const area = { lat: place.lat, lon: place.lon, size: sizeForMiles(spec.miles) };
  const map = await fetchArea(area, { id: 'custom', name: place.label }, onStatus);
  return { map, seed: randomSeed(), title: `${place.label} · ${spec.miles} mi` };
}

async function fetchArea(area: Area, meta: { id: string; name: string }, onStatus: (text: string) => void): Promise<MapData> {
  const key = `${area.lat.toFixed(4)},${area.lon.toFixed(4)},${area.size}`;
  const cached = await cacheGet<MapData>(key);
  if (cached) return { ...cached, id: meta.id, name: meta.name };

  onStatus(`Downloading ${(area.size / 1000).toFixed(1)} km of streets from OpenStreetMap… (can take up to a minute)`);
  const elements = await fetchOverpass(area, {
    onRetry: (round, wait) => onStatus(`The map servers are busy. Retrying in ${wait / 1000}s (attempt ${round + 1})…`),
  });
  onStatus(`Building the zone from ${elements.length.toLocaleString()} map features…`);
  const map = convertOsm(elements, area, meta);
  if (map.buildings.length === 0) throw new Error('No buildings mapped there. Try somewhere more urban.');
  await cacheSet(key, map);
  return map;
}
