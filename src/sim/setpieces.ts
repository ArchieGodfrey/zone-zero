import { CELL } from '../map/grid.ts';
import { elapsedMinutes } from './clock.ts';
import { SETPIECE_SCHEDULE, SETPIECES } from './config.ts';
import { UNREACHED } from './flowfield.ts';
import type { Forecast, SetPieceKind, World } from './world.ts';

const MINUTES_PER_DAY = 24 * 60;
/** The run starts at 06:00, so a clock time on a day is this many minutes in. */
const at = (stage: number, hour: number) => stage * MINUTES_PER_DAY + (hour - 6) * 60;
const SIDES = ['north', 'east', 'south', 'west'] as const;
type Side = (typeof SIDES)[number];
/** How far in from the edge a set piece arrives, so stragglers don't wander straight back off the map. */
const INSET_CELLS = 30;

/**
 * Scheduled events that give the week a shape (SETPIECE_SCHEDULE): survivors from outside to find
 * and screen, and hordes that arrive at dusk, growing to the last night; in endless, a horde every
 * dusk. With radio contact each is forecast hours ahead and marked on the map; without, they just come.
 */
export function updateSetPieces(w: World): void {
  const now = elapsedMinutes(w);
  if (!w.setPiecesPlanned) plan(w);
  for (const f of w.forecasts) {
    // Only someone outside can see what is coming: forecasts need radio contact.
    if (!f.announced && now >= f.announceAt && w.radio.contactAt >= 0) announce(w, f);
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

/** A reachable open cell just inside the map's edge, near the middle of one side. */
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
  const when = `${SETPIECES[f.kind].arriveHour}:00`;
  if (f.kind === 'convoy') {
    w.say('setpiece', 'warn', `On the radio: about ${f.size} survivors from outlying villages are making for the city from the ${f.side}, due around ${when}. Some may be carrying the infection: screen them.`, f);
  } else {
    w.say('setpiece', 'danger', `On the radio: a horde of about ${f.size} is moving on the city from the ${f.side}. Expect it at dusk, around ${when}. Prepare the ${f.side}ern streets.`, f);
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
    const carriers = Math.round(f.size * SETPIECES.convoy.carrierShare);
    for (let i = 0; i < f.size; i++) {
      const p = point();
      const c = w.spawnCivilian(p.x, p.y, 'shelter');
      if (i < carriers) c.incubation = w.rng.range(...SETPIECES.convoy.incubation);
    }
    w.reveals.push({ x: f.x, y: f.y, radius: spread * 2, until: w.t + 60 });
    w.say('setpiece', 'warn', `Survivors from outside have come into the city in the ${f.side}: reach them and invite them in`, f);
  } else {
    for (let i = 0; i < f.size; i++) {
      const p = point();
      w.spawnZombie(p.x, p.y);
    }
    w.reveals.push({ x: f.x, y: f.y, radius: spread * 2.5, until: w.t + 45 });
    w.say('setpiece', 'danger', `A horde has come into the city from the ${f.side}`, f);
  }
}

/** Metres from a forecast's arrival point to the edge of the map, for drawing its approach. */
export const approachFrom = (w: World, f: Forecast) => {
  const m = INSET_CELLS * CELL;
  return f.side === 'north' ? { x: f.x, y: -m } : f.side === 'south' ? { x: f.x, y: w.map.size + m } : f.side === 'west' ? { x: -m, y: f.y } : { x: w.map.size + m, y: f.y };
};
