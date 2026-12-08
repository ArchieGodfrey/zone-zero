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
      scenery: [],
      hq: { x: w.map.size / 2, y: w.map.size / 2 },
      startPopulation: 0,
    };
    buildDistricts(w);
    createBuildings(w);
    ensureHospital(w);
    chooseHq(w);
    w.city.startPopulation = populate(w);
  },
};

function buildDistricts(w: World): void {
  const { grid } = w;
  const n = grid.w * grid.h;
  const of = w.city.districtOf;
  const edge = Math.ceil(outskirts(w) / CELL);
  const open = new Uint8Array(n);
  const land: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = i % grid.w;
    const y = Math.floor(i / grid.w);
    if (grid.terrain[i] === WATER || Math.min(x, y, grid.w - 1 - x, grid.h - 1 - y) < edge) continue;
    open[i] = 1;
    if (!grid.solid(i)) land.push(i);
  }
  if (land.length === 0) return;
  const km2 = (n * CELL * CELL) / 1e6;
  const count = Math.max(CITY.minDistricts, Math.min(CITY.maxDistricts, Math.round(km2 / CITY.km2PerDistrict)));

  // Farthest-point sampling over a seeded sample of open cells spreads the first seeds out.
  const sample = Array.from({ length: Math.min(4000, land.length) }, () => land[Math.floor(w.rng.next() * land.length)]);
  let seeds = [sample[0]];
  const nearest = sample.map((c) => dist2(grid.w, c, seeds[0]));
  while (seeds.length < count) {
    let best = 0;
    for (let k = 1; k < sample.length; k++) if (nearest[k] > nearest[best]) best = k;
    seeds.push(sample[best]);
    for (let k = 0; k < sample.length; k++) nearest[k] = Math.min(nearest[k], dist2(grid.w, sample[k], sample[best]));
  }

  // Settle the seeds into the middle of their areas, then even the areas out: a district too big
  // counts its distances longer, one too small shorter, until each holds about its share.
  let dist: Int32Array[] = [];
  for (let round = 0; round < CITY.settleRounds; round++) {
    dist = seeds.map((s) => walkFrom(grid, open, s));
    assign(of, open, dist, seeds.map(() => 1));
    seeds = seeds.map((s, k) => middleOf(grid, of, k, s, land));
  }
  dist = seeds.map((s) => walkFrom(grid, open, s));
  const weight = seeds.map(() => 1);
  let reached = 0;
  for (let i = 0; i < n; i++) if (open[i] && dist.some((d) => d[i] >= 0)) reached++;
  const target = reached / seeds.length;
  for (let round = 0; round < CITY.evenRounds; round++) {
    const size = assign(of, open, dist, weight);
    size.forEach((s, k) => (weight[k] *= Math.min(1.25, Math.max(0.8, Math.sqrt(Math.max(1, s) / target)))));
  }
  assign(of, open, dist, weight);
  joinUp(grid, of, open, seeds);

  // A district too small to pick out is folded into its smallest neighbour.
  for (;;) {
    const size = new Array<number>(seeds.length).fill(0);
    for (let i = 0; i < n; i++) if (of[i] >= 0) size[of[i]]++;
    const small = size.findIndex((s) => s < target * CITY.minDistrictShare);
    if (small < 0 || seeds.length <= CITY.minDistricts) break;
    const next = neighboursOf(grid, of, small);
    if (next.size === 0) break;
    const into = [...next].sort((a, b) => size[a] - size[b])[0];
    for (let i = 0; i < n; i++) {
      if (of[i] === small) of[i] = into;
      else if (of[i] > small) of[i]--;
    }
    seeds.splice(small, 1);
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

const outskirts = (w: World) => Math.min(CITY.outskirtsM, w.map.size * CITY.outskirtsShare);

const dist2 = (gw: number, a: number, b: number) => ((a % gw) - (b % gw)) ** 2 + (Math.floor(a / gw) - Math.floor(b / gw)) ** 2;

function stepsFrom(grid: World['grid'], i: number): number[] {
  const x = i % grid.w;
  const out: number[] = [];
  if (x > 0) out.push(i - 1);
  if (x < grid.w - 1) out.push(i + 1);
  if (i >= grid.w) out.push(i - grid.w);
  if (i + grid.w < grid.w * grid.h) out.push(i + grid.w);
  return out;
}

/** Steps over open ground from a cell to every other it can reach; -1 where it cannot. */
function walkFrom(grid: World['grid'], open: Uint8Array, from: number): Int32Array {
  const d = new Int32Array(open.length).fill(-1);
  const queue = new Int32Array(open.length);
  let head = 0;
  let tail = 0;
  d[from] = 0;
  queue[tail++] = from;
  while (head < tail) {
    const i = queue[head++];
    for (const j of stepsFrom(grid, i)) {
      if (!open[j] || d[j] >= 0) continue;
      d[j] = d[i] + 1;
      queue[tail++] = j;
    }
  }
  return d;
}

/** Each open cell to the seed nearest it by walking, each seed's distances scaled by its weight; the sizes that gives. */
function assign(of: Int16Array, open: Uint8Array, dist: Int32Array[], weight: number[]): number[] {
  const size = new Array<number>(dist.length).fill(0);
  for (let i = 0; i < of.length; i++) {
    of[i] = -1;
    if (!open[i]) continue;
    let best = -1;
    let bestD = Infinity;
    for (let k = 0; k < dist.length; k++) {
      const d = dist[k][i];
      if (d < 0) continue;
      const scaled = d * weight[k];
      if (scaled < bestD) {
        bestD = scaled;
        best = k;
      }
    }
    of[i] = best;
    if (best >= 0) size[best]++;
  }
  return size;
}

/** The open land cell nearest the middle of a district, to seed it from next time. */
function middleOf(grid: World['grid'], of: Int16Array, k: number, fallback: number, land: number[]): number {
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (let i = 0; i < of.length; i++) {
    if (of[i] !== k) continue;
    sx += i % grid.w;
    sy += Math.floor(i / grid.w);
    count++;
  }
  if (count === 0) return fallback;
  const cx = sx / count;
  const cy = sy / count;
  let best = fallback;
  let bestD = Infinity;
  for (const i of land) {
    if (of[i] !== k) continue;
    const d = (i % grid.w - cx) ** 2 + (Math.floor(i / grid.w) - cy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Every district in one piece: stray patches cut off from their seed go to whichever district they touch. */
function joinUp(grid: World['grid'], of: Int16Array, open: Uint8Array, seeds: number[]): void {
  const keep = new Uint8Array(of.length);
  const queue = new Int32Array(of.length);
  let tail = 0;
  seeds.forEach((s, k) => {
    if (of[s] !== k) return;
    keep[s] = 1;
    queue[tail++] = s;
  });
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    for (const j of stepsFrom(grid, i)) {
      if (keep[j] || of[j] !== of[i]) continue;
      keep[j] = 1;
      queue[tail++] = j;
    }
  }
  for (let i = 0; i < of.length; i++) if (!keep[i]) of[i] = -1;
  for (let head = 0; head < tail; head++) {
    const i = queue[head];
    for (const j of stepsFrom(grid, i)) {
      if (!open[j] || of[j] >= 0) continue;
      of[j] = of[i];
      queue[tail++] = j;
    }
  }
}

function neighboursOf(grid: World['grid'], of: Int16Array, k: number): Set<number> {
  const out = new Set<number>();
  for (let i = 0; i < of.length; i++) {
    if (of[i] !== k) continue;
    for (const j of stepsFrom(grid, i)) if (of[j] >= 0 && of[j] !== k) out.add(of[j]);
  }
  return out;
}

function createBuildings(w: World): void {
  const { grid } = w;
  const districtAtCell = (cell: number) => (cell >= 0 ? w.city.districtOf[cell] : -1);
  const size = w.map.size;
  for (const b of w.map.buildings) {
    const [x, y] = polygonCentroid(b.pts);
    if (Math.min(x, y, size - x, size - y) < outskirts(w)) {
      w.city.scenery.push({ pts: b.pts, levels: b.levels });
      continue;
    }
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
    const h: Home = { id, x, y, cell, pts: b.pts, levels: b.levels, doors, district, residents: 0, infected: 0, ill: [], suspect: 0, traced: false, hp, maxHp: hp, breached: false };
    w.city.homes.push(h);
  }
}

/**
 * Every city has at least one hospital: where none was mapped, the largest public building that is
 * not a police station (the command post's) is turned into a field hospital.
 */
function ensureHospital(w: World): void {
  if (w.city.shelters.some((s) => s.kind === 'hospital')) return;
  const pick = w.city.shelters.filter((s) => s.kind !== 'police').sort((a, b) => b.capacity - a.capacity)[0];
  if (!pick) return;
  pick.kind = 'hospital';
  pick.name = `Field hospital at ${pick.name}`;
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
