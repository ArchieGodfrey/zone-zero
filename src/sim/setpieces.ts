import { CELL } from '../map/grid.ts';
import { clockAt, elapsedMinutes } from './clock.ts';
import { BARRICADE, BIG_WAVE, DEFENCE, SETPIECE_SCHEDULE, SETPIECES, VIRUS } from './config.ts';
import { MinHeap, UNREACHED } from './flowfield.ts';
import { isOccupied } from './shelters.ts';
import { inTerritory } from './wards.ts';
import { holdsFacility } from './landmarks.ts';

const EARLY_WARNING_MIN = 14 * 60;
/** How close a unit has to get to an outbreak's building to scout it. */
const SCOUT_M = 40;
import type { Forecast, SetPieceKind, World } from './world.ts';

const MINUTES_PER_DAY = 24 * 60;
/** The run starts at 06:00, so a clock time on a day is this many minutes in. */
const at = (stage: number, hour: number) => stage * MINUTES_PER_DAY + (hour - 6) * 60;
const SIDES = ['north', 'east', 'south', 'west'] as const;
type Side = (typeof SIDES)[number];
/** How far in from the cordon a set piece arrives: far enough that stragglers don't wander back out as breaches. */
const INSET_CELLS = 30;

/**
 * Scheduled events that give the week a shape (SETPIECE_SCHEDULE): survivors at the cordon to
 * screen, and hordes announced at dawn that arrive at dusk, growing to the last night; in endless,
 * a horde every dusk.
 * Each is forecast hours ahead and marked on the map so there is something to plan for.
 */
export function updateSetPieces(w: World): void {
  const now = elapsedMinutes(w);
  if (!w.setPiecesPlanned) plan(w);
  for (const f of w.forecasts) {
    if (f.outbreak && !f.scouted && !f.done) scout(w, f);
    // With the radio station on air, word of tonight's wave comes at dawn.
    const early = f.kind === 'horde' && (holdsFacility(w, 'radio') || w.mods.earlyWarning) ? f.arriveAt - EARLY_WARNING_MIN : f.announceAt;
    if (!f.announced && now >= Math.min(f.announceAt, early)) announce(w, f);
    if (!f.done && now >= f.arriveAt) arrive(w, f);
  }
  w.forecasts = w.forecasts.filter((f) => !f.done || now - f.arriveAt < 60);
  // Endless runs get a new horde every dusk, each larger than the last.
  if (w.endless && !w.forecasts.some((f) => !f.done && f.kind === 'horde')) {
    const stage = now < at(w.stage, SETPIECES.horde.arriveHour) ? w.stage : w.stage + 1;
    const last = SETPIECE_SCHEDULE[SETPIECE_SCHEDULE.length - 1];
    schedule(w, 'horde', stage, last.size + SETPIECES.horde.growth * Math.max(0, stage + 1 - last.day));
  }
}

function plan(w: World): void {
  w.setPiecesPlanned = true;
  for (const p of SETPIECE_SCHEDULE) schedule(w, p.kind, p.day - 1, p.size);
}

function schedule(w: World, kind: SetPieceKind, stage: number, size: number): void {
  const side = w.rng.pick([...SIDES]);
  const cell = arrivalCell(w, side);
  if (cell < 0) return;
  const spec = SETPIECES[kind];
  w.forecasts.push({
    id: w.newId(),
    kind,
    side,
    x: w.grid.centreX(cell),
    y: w.grid.centreY(cell),
    size,
    announceAt: at(stage, spec.announceHour),
    arriveAt: at(stage, spec.arriveHour),
    announced: false,
    done: false,
  });
}

/** A reachable open cell just inside the cordon, near the middle of one side. */
function arrivalCell(w: World, side: Side): number {
  const { grid } = w;
  const along = side === 'north' || side === 'south' ? grid.w : grid.h;
  for (let tries = 0; tries < 60; tries++) {
    const k = Math.floor(along * (0.3 + 0.4 * w.rng.next()));
    const [gx, gy] =
      side === 'north' ? [k, INSET_CELLS] : side === 'south' ? [k, grid.h - 1 - INSET_CELLS] : side === 'west' ? [INSET_CELLS, k] : [grid.w - 1 - INSET_CELLS, k];
    const cell = grid.nearestOpen(gy * grid.w + gx, 6);
    if (cell >= 0 && w.exitField.dist[cell] !== UNREACHED) return cell;
  }
  return -1;
}

function announce(w: World, f: Forecast): void {
  f.announced = true;
  const when = clockAt(f.arriveAt);
  if (f.kind === 'convoy') {
    w.say('setpiece', 'warn', `About ${f.size} survivors from outlying villages will reach the city from the ${f.side} around ${when}. Make room for them.`, f);
  } else {
    // Swarming waves are bigger than planned: the forecast says so.
    if (w.mutations.includes('swarms')) f.size = Math.round(f.size * VIRUS.swarmSize);
    const big = f.size >= BIG_WAVE ? 'A big night. ' : '';
    f.traits = waveTraits(w, f);
    const with_ = f.traits.length ? ` It brings ${f.traits.join(', ')}.` : '';
    w.say('setpiece', 'danger', `${big}Tonight's wave: about ${f.size} from the ${f.side}, due around ${when}.${with_} Its likely route is marked; barricades will turn it.`, f);
  }
}

function arrive(w: World, f: Forecast): void {
  f.done = true;
  const spread = SETPIECES[f.kind].spreadM;
  const point = () => {
    const cell = w.grid.nearestOpen(w.grid.cellAt(f.x + w.rng.range(-spread, spread), f.y + w.rng.range(-spread, spread)), 6);
    return cell >= 0 ? { x: w.grid.centreX(cell), y: w.grid.centreY(cell) } : f;
  };
  if (f.kind === 'convoy') {
    for (let i = 0; i < f.size; i++) {
      const p = point();
      w.spawnCivilian(p.x, p.y, 'shelter');
    }
    w.reveals.push({ x: f.x, y: f.y, radius: spread * 2, until: w.t + 60 });
    w.say('setpiece', 'warn', `The survivors have reached the city from the ${f.side}`, f);
  } else {
    const route = waveRoute(w, f);
    const bosses = bossesIn(w, f);
    for (let i = 0; i < f.size; i++) {
      const p = point();
      const z = w.spawnZombie(p.x, p.y);
      if (i < bosses) {
        z.boss = true;
        z.camo = false;
        z.hp = DEFENCE.boss.hp;
        z.speed *= DEFENCE.boss.speed;
      }
      if (route.length > 1) {
        z.march = route;
        z.marchAt = 0;
      }
    }
    w.reveals.push({ x: f.x, y: f.y, radius: spread * 2.5, until: w.t + 45 });
    w.say('setpiece', 'danger', f.outbreak ? 'The infected have set off for the command post along the red route' : `The wave has reached the city from the ${f.side}`, f);
  }
}

/** Metres from a forecast's arrival point to the edge of the map, for drawing its approach. */
export const approachFrom = (w: World, f: Forecast) => {
  const m = INSET_CELLS * CELL;
  return f.side === 'north' ? { x: f.x, y: -m } : f.side === 'south' ? { x: f.x, y: w.map.size + m } : f.side === 'west' ? { x: -m, y: f.y } : { x: w.map.size + m, y: f.y };
};

const routes = new WeakMap<Forecast, { key: string; cells: number[] }>();
const ROUTE_REFRESH_S = 5;

/**
 * Where a wave will go: the cheapest walk from where it arrives to the nearest occupied public
 * building (or the command post), through barricades only where there is no way round. Barricades
 * built at dusk redraw it, which is the point: streets are lanes, and the player shapes them.
 */
export function waveRoute(w: World, f: Forecast): number[] {
  let held = 0;
  for (const s of w.shelters) if (isOccupied(s)) held++;
  const key = `${w.barricadeVersion}:${held}:${Math.floor(w.t / ROUTE_REFRESH_S)}`;
  const cached = routes.get(f);
  if (cached && cached.key === key) return cached.cells;
  const cells = findRoute(w, w.grid.nearestOpen(w.grid.cellAt(f.x, f.y), 8));
  routes.set(f, { key, cells });
  return cells;
}

/** The walk the dead take from a cell to the nearest occupied building you hold, or the command post. */
export const routeFrom = (w: World, from: number) => findRoute(w, from);

function findRoute(w: World, from: number): number[] {
  const { grid } = w;
  if (from < 0) return [];
  const goals = new Set<number>();
  // Waves go for what you hold: the lit, occupied buildings in your territory.
  for (const s of w.shelters) if (isOccupied(s) && inTerritory(w, s)) for (const d of s.doors) goals.add(d);
  const hq = grid.nearestOpen(grid.cellAt(w.hq.x, w.hq.y), 8);
  if (hq >= 0) goals.add(hq);
  const n = grid.w * grid.h;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const heap = new MinHeap();
  dist[from] = 0;
  heap.push(from);
  let end = -1;
  while (heap.size > 0) {
    const key = heap.pop();
    const i = key % n;
    const d = Math.floor(key / n);
    if (d > dist[i]) continue;
    if (goals.has(i)) {
      end = i;
      break;
    }
    const x = i % grid.w;
    for (const j of [i - 1, i + 1, i - grid.w, i + grid.w]) {
      if (j < 0 || j >= n || (j === i - 1 && x === 0) || (j === i + 1 && x === grid.w - 1)) continue;
      if (grid.solid(j) && !goals.has(j)) continue;
      const step = 1 + (grid.barricade[j] > 0 ? BARRICADE.bashCost / 10 : 0);
      if (dist[i] + step >= dist[j]) continue;
      dist[j] = dist[i] + step;
      prev[j] = i;
      heap.push(Math.round(dist[j]) * n + j);
    }
  }
  if (end < 0) return [];
  const path: number[] = [];
  for (let c = end; c >= 0; c = prev[c]) path.push(c);
  return path.reverse();
}

/**
 * An outbreak in a building: its infected gather there, unseen, and set off for the command post at
 * `departAt` (minutes into the run). Its route is marked from the start; how many there are and
 * when they leave is only known once a unit reaches the building and scouts it.
 */
export function scheduleOutbreak(w: World, cell: number, size: number, departAt: number): Forecast {
  const f: Forecast = {
    id: w.newId(),
    kind: 'horde',
    side: 'north',
    x: w.grid.centreX(cell),
    y: w.grid.centreY(cell),
    size,
    announceAt: elapsedMinutes(w),
    arriveAt: departAt,
    announced: true,
    done: false,
    outbreak: true,
    scouted: false,
  };
  w.forecasts.push(f);
  return f;
}

/** What a forecast says, as far as anyone knows: an outbreak nobody has scouted keeps its size and time hidden. */
export function forecastText(f: Forecast): { what: string; when: string } {
  const hidden = f.outbreak && !f.scouted;
  if (f.kind === 'convoy') return { what: `${f.size} survivors`, when: clockAt(f.arriveAt) };
  return { what: hidden ? 'Outbreak of ? infected' : `${f.outbreak ? 'Outbreak' : 'Horde'} of ~${f.size}`, when: hidden ? '??:??' : clockAt(f.arriveAt) };
}

/** Units at an unscouted outbreak report back; by day this runs whenever a unit is moved. */
export function scoutOutbreaks(w: World): void {
  for (const f of w.forecasts) if (f.outbreak && !f.scouted && !f.done) scout(w, f);
}

/** A unit at an outbreak's building scouts it: how many there are, and when they will set off. */
function scout(w: World, f: Forecast): void {
  const near = (u: { x: number; y: number; dead: boolean }) => !u.dead && Math.hypot(u.x - f.x, u.y - f.y) <= SCOUT_M;
  if (!w.squads.some(near) && !w.vehicles.some(near)) return;
  f.scouted = true;
  w.say('find', 'warn', `Scout report from ${w.places.describe(f.x, f.y).replace(/^(at|on|in) /, '')}: about ${f.size} infected, setting off for the command post around ${clockAt(f.arriveAt)} along the marked route.`, f);
}

/** Abominations come from the later nights, one for every so many in the wave. */
const bossesIn = (w: World, f: Forecast) => (w.mutations.includes('abominations') ? Math.max(1, Math.floor(f.size / DEFENCE.boss.perWave)) : 0);

/** What a wave will bring, from what the virus has become: each needs its own answer. */
function waveTraits(w: World, f: Forecast): string[] {
  const out: string[] = [];
  if (w.mutations.includes('runners')) out.push('runners');
  if (w.mutations.includes('stalkers')) out.push('stalkers (only seen up close, by floodlit nests or thermal towers)');
  if (w.mutations.includes('brutes')) out.push('brutes (two hits, or one from heavy calibre)');
  const bosses = bossesIn(w, f);
  if (bosses > 0) out.push(`${bosses} abomination${bosses === 1 ? '' : 's'} (tough, and they burst into runners)`);
  return out;
}
