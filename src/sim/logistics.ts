import { BUILDING, forEachCellInPolygon, OPEN } from '../map/grid.ts';
import { completeCheckpoint } from './checkpoints.ts';
import { CHECKPOINT_WORK, CREW, STRUCTURES } from './config.ts';
import { walkPath } from './movement.ts';
import { findPath } from './pathfind.ts';
import { completeStructure } from './structures.ts';
import type { Crew, Home, Job, JobKind, Point, World } from './world.ts';

const FIREBREAK_WORK_S = 15;

/**
 * Knocks a home down for a firebreak: residents leave for the nearest shelter, and its ground
 * becomes open street that people and zombies can cross.
 */
export function demolishHome(w: World, h: Home | undefined): void {
  if (!h || h.demolished) return;
  const { grid } = w;
  const people = h.residents;
  h.residents = 0;
  h.incubating = [];
  h.active = false;
  h.demolished = true;
  forEachCellInPolygon(grid, h.pts, (i) => {
    if (grid.terrain[i] === BUILDING) grid.terrain[i] = OPEN;
  });
  grid.setZone(grid.zone);
  w.barricadesChanged();
  w.homesDirty = true;
  for (let k = 0; k < people; k++) w.spawnCivilian(h.x + w.rng.range(-3, 3), h.y + w.rng.range(-3, 3), 'shelter');
  w.say('info', 'info', `A home ${w.places.describe(h.x, h.y)} was knocked down for a firebreak`, h);
}

export interface Base extends Point {
  /** Stable reference for orders: 'hq', 's:<shelter id>' or 'd:<structure id>'. */
  ref: string;
  name: string;
}

/** Shelters that can also send people and vehicles out: open police and fire stations you've found. */
const BASE_KINDS = new Set(['police', 'fire']);

/**
 * Where crews, squads and vehicles set out from and supply runs unload: the command post, every
 * supply depot, and police and fire stations that are open.
 */
export function baseList(w: World): Base[] {
  const out: Base[] = [{ ref: 'hq', name: 'Command post', x: w.hq.x, y: w.hq.y }];
  for (const s of w.shelters) {
    if ((!BASE_KINDS.has(s.kind) && s.speciality !== 'barracks') || !s.active || !s.discovered || s.overrun) continue;
    // Units leave by the front door: the building's centre is inside its walls.
    const door = s.doors.find((d) => w.grid.open(d)) ?? s.doors[0];
    out.push({ ref: `s:${s.id}`, name: s.name, x: w.grid.centreX(door), y: w.grid.centreY(door) });
  }
  for (const d of w.structures) {
    if (d.kind === 'depot' && !d.dead) out.push({ ref: `d:${d.id}`, name: `Depot ${w.places.describe(d.x, d.y)}`, x: d.x, y: d.y });
  }
  return out;
}

export function bases(w: World): Point[] {
  return baseList(w);
}

/** The base an order names, or the nearest to (x, y) if it names none or that base is gone. */
export function baseFor(w: World, ref: string | undefined, x: number, y: number): Base {
  const list = baseList(w);
  const named = ref ? list.find((b) => b.ref === ref) : undefined;
  return named ?? list.reduce((a, b) => (Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b));
}

export function nearestBase(w: World, x: number, y: number): Point {
  return bases(w).reduce((a, b) => (Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b));
}

/** A crew waiting at a base is indoors: unseen, and out of harm's way until it sets out. */
export const indoors = (w: World, c: Crew) => c.state === 'idle' && baseList(w).some((b) => Math.hypot(b.x - c.x, b.y - c.y) < INDOORS_M);
const INDOORS_M = 4;

export function createCrew(w: World, x: number, y: number): Crew {
  const crew: Crew = {
    id: w.newId(),
    x,
    y,
    hp: CREW.hp,
    state: 'idle',
    jobId: -1,
    path: null,
    pathIndex: 0,
    heading: 0,
    vx: 0,
    vy: 0,
    lastHitAt: -Infinity,
    dead: false,
  };
  w.crews.push(crew);
  return crew;
}

/** Queues a paid-for construction order for the next free crew. */
export function addJob(w: World, kind: JobKind, cells: number[], hp = 0): Job {
  const first = cells[0];
  const job: Job = {
    id: w.newId(),
    kind,
    x: w.grid.centreX(first),
    y: w.grid.centreY(first),
    cells: [...cells],
    work: workFor(kind),
    crewId: -1,
    hp,
  };
  w.jobs.push(job);
  w.structureVersion++;
  return job;
}

/** Cancels unbuilt orders within radius of a point and returns what they cost, for a refund. */
export function cancelJobsNear(w: World, x: number, y: number, radius: number, refund: (job: Job, cellsLeft: number) => void): number {
  let cancelled = 0;
  for (const job of w.jobs) {
    const before = job.cells.length;
    job.cells = job.cells.filter((c) => Math.hypot(w.grid.centreX(c) - x, w.grid.centreY(c) - y) > radius);
    const removed = before - job.cells.length;
    if (removed === 0) continue;
    refund(job, removed);
    cancelled += removed;
  }
  if (cancelled > 0) {
    w.jobs = w.jobs.filter((j) => j.cells.length > 0);
    w.structureVersion++;
  }
  return cancelled;
}

export function updateCrews(w: World, dt: number): void {
  for (const crew of w.crews) {
    if (crew.dead) continue;
    const ox = crew.x;
    const oy = crew.y;
    act(w, crew, dt);
    crew.vx = (crew.x - ox) / dt;
    crew.vy = (crew.y - oy) / dt;
    if (crew.vx !== 0 || crew.vy !== 0) crew.heading = Math.atan2(crew.vy, crew.vx);
  }
}

export function damageCrew(w: World, crew: Crew): void {
  crew.hp -= 1;
  crew.lastHitAt = w.t;
  if (crew.hp > 0) return;
  crew.dead = true;
  const job = w.jobs.find((j) => j.id === crew.jobId);
  if (job) job.crewId = -1;
  w.spawnZombie(crew.x, crew.y);
  w.say('squad-overrun', 'danger', `A work crew was overrun ${w.places.describe(crew.x, crew.y)}`, crew);
}

function act(w: World, crew: Crew, dt: number): void {
  const { grid } = w;
  const cell = grid.cellAt(crew.x, crew.y);
  const step = CREW.speed * dt;
  const job = w.jobs.find((j) => j.id === crew.jobId);
  if (crew.jobId >= 0 && !job) {
    crew.jobId = -1;
    goHome(w, crew, cell);
  }

  switch (crew.state) {
    case 'idle': {
      const next = w.jobs.find((j) => j.crewId < 0 && reachable(w, cell, j));
      if (!next) return;
      next.crewId = crew.id;
      crew.jobId = next.id;
      crew.path = findPath(grid, cell, next.cells[0]);
      crew.pathIndex = 0;
      crew.state = 'travel';
      return;
    }
    case 'travel':
      if (walkPath(w, crew, step, cell, true)) crew.state = 'work';
      return;
    case 'work': {
      if (!job) return;
      job.work -= dt;
      if (job.work > 0) return;
      finishPiece(w, job);
      if (job.cells.length > 0) {
        job.work = workFor(job.kind);
        crew.path = findPath(grid, cell, job.cells[0]);
        crew.pathIndex = 0;
        crew.state = 'travel';
        return;
      }
      w.jobs = w.jobs.filter((j) => j !== job);
      crew.jobId = -1;
      w.structureVersion++;
      goHome(w, crew, cell);
      return;
    }
    case 'return':
      if (walkPath(w, crew, step, cell, true)) crew.state = 'idle';
      // A new order while walking back can be taken straight away.
      else if (w.jobs.some((j) => j.crewId < 0)) crew.state = 'idle';
  }
}

function finishPiece(w: World, job: Job): void {
  const cell = job.cells.shift();
  if (cell === undefined) return;
  w.structureVersion++;
  if (job.kind === 'barricade') {
    if (w.grid.solid(cell) || w.grid.barricade[cell] > 0) return;
    w.grid.barricade[cell] = job.hp;
    w.barricadesChanged();
  } else if (job.kind === 'checkpoint') {
    completeCheckpoint(w, cell);
  } else if (job.kind === 'firebreak') {
    demolishHome(w, w.homes[job.hp]);
  } else {
    completeStructure(w, job.kind, cell);
  }
}

function goHome(w: World, crew: Crew, cell: number): void {
  const base = nearestBase(w, crew.x, crew.y);
  crew.path = findPath(w.grid, cell, w.grid.cellAt(base.x, base.y));
  crew.pathIndex = 0;
  crew.state = 'return';
}

function reachable(w: World, from: number, job: Job): boolean {
  return from >= 0 && job.cells.length > 0 && !w.grid.solid(job.cells[0]);
}

export function workFor(kind: JobKind): number {
  if (kind === 'barricade') return CREW.barricadeWork;
  if (kind === 'checkpoint') return CHECKPOINT_WORK;
  if (kind === 'firebreak') return FIREBREAK_WORK_S;
  return STRUCTURES[kind].work;
}
