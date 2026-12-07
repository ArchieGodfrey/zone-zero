import { polygonArea, polygonCentroid } from '../../../map/geom.ts';
import { CELL, entranceCells, WATER } from '../../../map/grid.ts';
import type { PoiKind } from '../../../map/types.ts';
import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { CITY } from './config.ts';
import type { District, Home, Shelter } from './types.ts';

const SHELTER_NAMES: Record<PoiKind, string> = {
  hospital: 'Hospital',
  police: 'Police station',
  fire: 'Fire station',
  school: 'School',
  pharmacy: 'Pharmacy',
  supermarket: 'Supermarket',
  hardware: 'Hardware store',
  fuel: 'Fuel station',
  community: 'Community centre',
};

/** The city as it stands: its districts, the homes people live in, and the public buildings that can shelter them. */
export const city: Feature = {
  name: 'city',
  init(w) {
    const n = w.grid.w * w.grid.h;
    w.city = {
      districts: [],
      districtOf: new Int16Array(n).fill(-1),
      homes: [],
      shelters: [],
      homeDoorOf: new Int32Array(n).fill(-1),
      shelterDoorOf: new Int32Array(n).fill(-1),
      hq: { x: w.map.size / 2, y: w.map.size / 2 },
      startPopulation: 0,
    };
    buildDistricts(w);
    createBuildings(w);
    chooseHq(w);
    w.city.startPopulation = populate(w);
  },
};

function buildDistricts(w: World): void {
  const { grid } = w;
  const n = grid.w * grid.h;
  const km2 = (n * CELL * CELL) / 1e6;
  const count = Math.max(CITY.minDistricts, Math.min(CITY.maxDistricts, Math.round(km2 / CITY.km2PerDistrict)));
  const land: number[] = [];
  for (let i = 0; i < n; i++) if (grid.terrain[i] !== WATER && !grid.solid(i)) land.push(i);
  if (land.length === 0) return;

  // Farthest-point sampling over a seeded sample of open cells keeps districts evenly sized.
  const sample = Array.from({ length: Math.min(4000, land.length) }, () => land[Math.floor(w.rng.next() * land.length)]);
  const seeds = [sample[0]];
  const nearest = sample.map((c) => dist2(grid.w, c, seeds[0]));
  while (seeds.length < count) {
    let best = 0;
    for (let k = 1; k < sample.length; k++) if (nearest[k] > nearest[best]) best = k;
    seeds.push(sample[best]);
    for (let k = 0; k < sample.length; k++) nearest[k] = Math.min(nearest[k], dist2(grid.w, sample[k], sample[best]));
  }

  const of = w.city.districtOf;
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  seeds.forEach((s, k) => {
    of[s] = k;
    queue[tail++] = s;
  });
  while (head < tail) {
    const i = queue[head++];
    const x = i % grid.w;
    for (const j of [i - 1, i + 1, i - grid.w, i + grid.w]) {
      if (j < 0 || j >= n || (j === i - 1 && x === 0) || (j === i + 1 && x === grid.w - 1)) continue;
      if (of[j] !== -1 || grid.terrain[j] === WATER) continue;
      of[j] = of[i];
      queue[tail++] = j;
    }
  }

  const sums = seeds.map(() => ({ x: 0, y: 0, n: 0 }));
  const links = new Set<string>();
  for (let i = 0; i < n; i++) {
    const k = of[i];
    if (k < 0) continue;
    sums[k].x += grid.centreX(i);
    sums[k].y += grid.centreY(i);
    sums[k].n++;
    const right = i % grid.w < grid.w - 1 ? of[i + 1] : -1;
    const below = i + grid.w < n ? of[i + grid.w] : -1;
    for (const other of [right, below]) if (other >= 0 && other !== k) links.add(k < other ? `${k},${other}` : `${other},${k}`);
  }
  const used = new Map<string, number>();
  w.city.districts = seeds.map((seed, k): District => {
    const c = sums[k].n ? { x: sums[k].x / sums[k].n, y: sums[k].y / sums[k].n } : { x: grid.centreX(seed), y: grid.centreY(seed) };
    const street = w.places.streetNear(c.x, c.y, 160) ?? w.places.streetNear(grid.centreX(seed), grid.centreY(seed), 300) ?? `District ${k + 1}`;
    const seen = used.get(street) ?? 0;
    used.set(street, seen + 1);
    return { id: k, name: seen ? `${street} ${['North', 'South', 'East', 'West'][seen % 4]}` : street, x: c.x, y: c.y, cells: sums[k].n, neighbours: [] };
  });
  for (const l of links) {
    const [a, b] = l.split(',').map(Number);
    w.city.districts[a].neighbours.push(b);
    w.city.districts[b].neighbours.push(a);
  }
}

const dist2 = (gw: number, a: number, b: number) => ((a % gw) - (b % gw)) ** 2 + (Math.floor(a / gw) - Math.floor(b / gw)) ** 2;

function createBuildings(w: World): void {
  const { grid } = w;
  const districtAtCell = (cell: number) => (cell >= 0 ? w.city.districtOf[cell] : -1);
  for (const b of w.map.buildings) {
    const [x, y] = polygonCentroid(b.pts);
    const cell = grid.cellAt(x, y);
    if (b.poi) {
      const spec = CITY.shelter;
      const doors = entranceCells(grid, b.pts, Math.min(spec.maxDoors, 1 + Math.floor(polygonArea(b.pts) / spec.m2PerDoor)));
      const district = districtAtCell(doors[0] ?? cell);
      if (doors.length === 0 || district < 0) continue;
      const id = w.city.shelters.length;
      for (const d of doors) w.city.shelterDoorOf[d] = id;
      const capacity = Math.round(polygonArea(b.pts) * b.levels * spec.capacityPerM2Level);
      const s: Shelter = {
        id,
        kind: b.poi,
        name: b.name ?? SHELTER_NAMES[b.poi],
        x,
        y,
        pts: b.pts,
        levels: b.levels,
        doors,
        district,
        capacity: Math.min(spec.maxCapacity, Math.max(spec.minCapacity, capacity)),
        occupants: 0,
        infected: 0,
        ill: [],
        hp: spec.hp,
        maxHp: spec.hp,
        overrun: false,
      };
      w.city.shelters.push(s);
      continue;
    }
    const doors = entranceCells(grid, b.pts, CITY.home.doors);
    const district = districtAtCell(doors[0] ?? cell);
    if (doors.length === 0 || district < 0) continue;
    const id = w.city.homes.length;
    for (const d of doors) if (w.city.homeDoorOf[d] < 0) w.city.homeDoorOf[d] = id;
    const hp = Math.min(CITY.home.maxHp, CITY.home.baseHp + CITY.home.hpPerLevel * b.levels);
    const h: Home = { id, x, y, cell, pts: b.pts, levels: b.levels, doors, district, residents: 0, infected: 0, ill: [], suspect: 0, hp, maxHp: hp, breached: false };
    w.city.homes.push(h);
  }
}

/** The command post sits in the police station nearest the middle, or failing that any public building there. */
function chooseHq(w: World): void {
  const mid = { x: w.map.size / 2, y: w.map.size / 2 };
  const byDistance = [...w.city.shelters].sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y));
  const s = byDistance.find((x) => x.kind === 'police') ?? byDistance[0];
  if (!s) return;
  const door = s.doors[0];
  w.city.hq = { x: w.grid.centreX(door), y: w.grid.centreY(door) };
}

/** Shares the city's people between its homes by floor area. */
function populate(w: World): number {
  const km2 = (w.grid.w * w.grid.h * CELL * CELL) / 1e6;
  const total = CITY.peoplePerKm2 * km2;
  const weights = w.city.homes.map((h) => polygonArea(h.pts) * h.levels);
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return 0;
  let placed = 0;
  w.city.homes.forEach((h, k) => {
    const expected = (weights[k] / sum) * total;
    h.residents = Math.floor(expected) + (w.rng.next() < expected % 1 ? 1 : 0);
    placed += h.residents;
  });
  return placed;
}
