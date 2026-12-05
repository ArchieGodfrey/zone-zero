import { computeVision } from './vision.ts';
import { CELL, ROAD } from '../map/grid.ts';
import { clockAt, elapsedMinutes } from './clock.ts';
import { BARRICADE, BIG_WAVE, CAMPAIGN, CLOCK, DEFENCE, SETPIECES, VIRUS } from './config.ts';
import { MinHeap } from './flowfield.ts';
import { holdsFacility } from './landmarks.ts';

import type { Forecast, World } from './world.ts';

const EARLY_WARNING_MIN = 14 * 60;
const HORDE_SPREAD_M = 6;

const MINUTES_PER_DAY = 24 * 60;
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
  for (const f of w.forecasts) {
    // With the radio station on air, word of tonight's wave comes at dawn.
    const early = f.kind === 'horde' && (holdsFacility(w, 'radio') || w.mods.earlyWarning) ? f.arriveAt - EARLY_WARNING_MIN : f.announceAt;
    if (!f.announced && now >= Math.min(f.announceAt, early)) announce(w, f);
    if (!f.done && now >= f.arriveAt) arrive(w, f);
  }
  w.forecasts = w.forecasts.filter((f) => !f.done || now - f.arriveAt < 60);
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
  if (f.kind === 'horde') w.wavesTonight++;
  f.done = true;
  // A wave bunches up at its entry, inside the fog's edge; survivors spread wider.
  const spread = f.kind === 'horde' ? HORDE_SPREAD_M : SETPIECES[f.kind].spreadM;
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
    }
    computeVision(w);
    w.say('setpiece', 'danger', `${f.size} of the dead are coming in from the ${f.side}`, f);
  }
}

/** Metres from a forecast's arrival point to the edge of the map, for drawing its approach. */
export const approachFrom = (w: World, f: Forecast) => {
  const m = INSET_CELLS * CELL;
  return f.side === 'north' ? { x: f.x, y: -m } : f.side === 'south' ? { x: f.x, y: w.map.size + m } : f.side === 'west' ? { x: -m, y: f.y } : { x: w.map.size + m, y: f.y };
};

const routes = new WeakMap<Forecast, { key: string; cells: number[] }>();

/**
 * Where a wave will go: the cheapest walk from where it arrives to the command post, through
 * barricades only where there is no way round. It changes only when barricades do.
 */
export function waveRoute(w: World, f: Forecast): number[] {
  const key = `${w.barricadeVersion}`;
  const cached = routes.get(f);
  if (cached && cached.key === key) return cached.cells;
  const cells = findRoute(w, w.grid.nearestOpen(w.grid.cellAt(f.x, f.y), 8));
  routes.set(f, { key, cells });
  return cells;
}

/** The walk the dead take from a cell to the command post. */
export const routeFrom = (w: World, from: number) => findRoute(w, from);

function findRoute(w: World, from: number): number[] {
  const hq = w.grid.nearestOpen(w.grid.cellAt(w.hq.x, w.hq.y), 8);
  return hq >= 0 ? routeTo(w, from, new Set([hq])) : [];
}

/** The cheapest walk from a cell to the nearest of some goal cells, round barricades where it can. */
export function routeTo(w: World, from: number, goals: ReadonlySet<number>): number[] {
  const { grid } = w;
  if (from < 0 || goals.size === 0) return [];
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

/** Cells a wave comes in at: this far inside a district you know from the fog, so it starts in view. */
const ENTRY_DEPTH = [4, 8] as const;

/**
 * Tonight's wave: so many zombies, split between a few entry points where the roads come out of
 * the fog, more of both each night. Marked from dawn so the day can be planned around them.
 */
export function planNight(w: World): void {
  const stage = w.stage;
  const sizes = CAMPAIGN.waves;
  const total = stage < sizes.length ? sizes[stage] : sizes[sizes.length - 1] + CAMPAIGN.endlessGrowth * (stage + 1 - sizes.length);
  const entries = entryCells(w, Math.min(CAMPAIGN.maxEntries, 1 + Math.floor(stage / 2)));
  if (entries.length === 0) return;
  const dusk = stage * MINUTES_PER_DAY + (CLOCK.nightfallMinute - CLOCK.startMinute);
  entries.forEach((cell, k) => {
    const x = w.grid.centreX(cell);
    const y = w.grid.centreY(cell);
    const share = Math.floor(total / entries.length) + (k < total % entries.length ? 1 : 0);
    w.forecasts.push({
      id: w.newId(),
      kind: 'horde',
      side: sideOf(w, x, y),
      x,
      y,
      size: share,
      announceAt: elapsedMinutes(w),
      arriveAt: dusk,
      announced: true,
      done: false,
    });
  });
}

/** Road cells just inside the fog's edge, spread as far apart as they can be. */
function entryCells(w: World, count: number): number[] {
  const { grid } = w;
  const known = w.knownCells;
  if (known.length === 0) return [];
  const n = grid.w * grid.h;
  // How far each known cell is from the fog, out to the deepest an entry may be.
  const depth = new Int16Array(n).fill(-1);
  let frontier: number[] = [];
  for (let i = 0; i < n; i++) {
    if (known[i]) continue;
    depth[i] = 0;
    frontier.push(i);
  }
  for (let d = 1; d <= ENTRY_DEPTH[1] && frontier.length > 0; d++) {
    const next: number[] = [];
    for (const i of frontier) {
      const x = i % grid.w;
      for (const j of [i - 1, i + 1, i - grid.w, i + grid.w]) {
        if (j < 0 || j >= n || depth[j] >= 0 || (j === i - 1 && x === 0) || (j === i + 1 && x === grid.w - 1)) continue;
        depth[j] = d;
        next.push(j);
      }
    }
    frontier = next;
  }
  const hq = grid.nearestOpen(grid.cellAt(w.hq.x, w.hq.y), 8);
  const candidates: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!known[i] || depth[i] < ENTRY_DEPTH[0] || grid.terrain[i] !== ROAD || !grid.open(i) || grid.isEdge(i)) continue;
    candidates.push(i);
  }
  const reachable = (c: number) => hq >= 0 && routeTo(w, c, new Set([hq])).length > 0;
  const chosen: number[] = [];
  const dist = (a: number, b: number) => Math.hypot((a % grid.w) - (b % grid.w), Math.floor(a / grid.w) - Math.floor(b / grid.w));
  for (let tries = 0; chosen.length < count && tries < 40 && candidates.length > 0; tries++) {
    // The first at random; each after it the candidate furthest from those already chosen, of a few drawn.
    let best = -1;
    let bestD = -1;
    for (let k = 0; k < (chosen.length === 0 ? 1 : 12); k++) {
      const c = candidates[Math.floor(w.rng.next() * candidates.length)];
      const d = chosen.length === 0 ? 0 : Math.min(...chosen.map((o) => dist(o, c)));
      if (d > bestD) {
        bestD = d;
        best = c;
      }
    }
    if (best >= 0 && !chosen.includes(best) && (chosen.length === 0 || bestD > ENTRY_MIN_APART_CELLS) && reachable(best)) chosen.push(best);
  }
  return chosen;
}

/** Entry points closer than this would read as one. */
const ENTRY_MIN_APART_CELLS = 25;

function sideOf(w: World, x: number, y: number): Side {
  const dx = x - w.hq.x;
  const dy = y - w.hq.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'east' : 'west') : dy > 0 ? 'south' : 'north';
}

/** An outbreak in a building: its infected set off for the command post at `departAt` (minutes into the run). */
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
  };
  w.forecasts.push(f);
  return f;
}

/** What a forecast says: how many, and when. */
export function forecastText(f: Forecast): { what: string; when: string } {
  if (f.kind === 'convoy') return { what: `${f.size} survivors`, when: clockAt(f.arriveAt) };
  return { what: `${f.size} zombies`, when: 'nightfall' };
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
