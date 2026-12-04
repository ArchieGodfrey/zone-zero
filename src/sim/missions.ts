import { orderDefend } from './squads.ts';
import { orderVehicle } from './vehicles.ts';
import type { Point, Squad, Vehicle, World } from './world.ts';

/** How often an escort re-plots its way to the people it is guarding. */
const ESCORT_REPATH_S = 2;
/** Close enough to the group: no need to move. */
const ESCORT_NEAR_M = 8;
const VEHICLE_ESCORT_NEAR_M = 14;
/** People this close to the one being followed count as the same group. */
export const GROUP_RADIUS_M = 15;
const SCOUT_MAX_M = 320;
const SCOUT_STEP_M = 18;
const SCOUT_DIRECTIONS = 16;

type Unit = Squad | Vehicle;

const isSquad = (u: Unit): u is Squad => 'postX' in u;

/** Ends whatever standing mission a unit had, when the player gives it a new order. */
export function clearMission(u: Unit): void {
  u.escort = -1;
  u.scouting = false;
}

/**
 * Escort: follow one person (and the group around them) until they reach where they were going:
 * a shelter, home or the cordon. Prefers someone in the group who is heading somewhere.
 */
export function startEscort(w: World, units: Unit[], civilian: number): boolean {
  const c = w.civilians.find((x) => x.id === civilian && !x.dead);
  if (!c) return false;
  const group = w.civilians.filter((x) => !x.dead && Math.hypot(x.x - c.x, x.y - c.y) < GROUP_RADIUS_M);
  const leader = group.find((x) => x.intent === 'shelter' || x.intent === 'evacuate' || x.intent === 'home') ?? c;
  for (const u of units) {
    clearMission(u);
    u.escort = leader.id;
    u.escortTimer = 0;
    if (isSquad(u)) {
      u.queue = [];
      u.route = null;
      u.returnTo = null;
    } else u.queue = [];
  }
  w.say('info', 'good', `Escorting ${group.length} ${group.length === 1 ? 'person' : 'people'} ${w.places.describe(c.x, c.y)}`, c);
  return true;
}

/** Gather: visit every discovered find not yet collected, nearest first, then go back to the post. */
export function startGather(w: World, units: Unit[]): number {
  const finds = w.finds.filter((f) => f.discovered && !f.collected).map((f): Point => ({ x: w.grid.centreX(f.cell), y: w.grid.centreY(f.cell) }));
  if (finds.length === 0) {
    w.say('info', 'warn', 'No finds discovered yet: scout the fog to turn some up');
    return 0;
  }
  for (const u of units) {
    clearMission(u);
    const home: Point = isSquad(u) ? { x: u.postX, y: u.postY } : (u.post ?? { x: u.x, y: u.y });
    const stops = nearestChain(u, finds);
    const [first, ...rest] = stops;
    if (isSquad(u)) {
      u.route = null;
      u.queue = [...rest, home];
      orderDefend(w, u, first.x, first.y);
    } else {
      u.queue = [...rest, home];
      orderVehicle(w, u, first.x, first.y);
    }
  }
  w.say('info', 'info', `Gathering ${finds.length} find${finds.length > 1 ? 's' : ''}, then returning`);
  return finds.length;
}

/** Scout: keep heading for the nearest ground nobody has seen yet, until there is none nearby. */
export function startScout(w: World, units: Unit[]): void {
  for (const u of units) {
    clearMission(u);
    u.scouting = true;
    u.escortTimer = 0;
    if (isSquad(u)) {
      u.route = null;
      u.queue = [];
    } else u.queue = [];
  }
  if (units.length) w.say('info', 'info', `${units.length > 1 ? `${units.length} units are` : 'A unit is'} scouting the fog`);
}

/** Runs escorts and scouting for squads and vehicles each tick. */
export function updateMissions(w: World, dt: number): void {
  for (const s of w.squads) if (!s.dead) runMission(w, s, dt);
  for (const v of w.vehicles) if (!v.dead && !v.stranded) runMission(w, v, dt);
}

function runMission(w: World, u: Unit, dt: number): void {
  if (u.escort < 0 && !u.scouting) return;
  u.escortTimer -= dt;
  if (u.escortTimer > 0) return;
  u.escortTimer = ESCORT_REPATH_S;
  if (u.escort >= 0) return escort(w, u);
  scout(w, u);
}

function escort(w: World, u: Unit): void {
  const c = w.civilians.find((x) => x.id === u.escort && !x.dead);
  if (!c) {
    u.escort = -1;
    w.say('info', 'good', 'Escort complete: they made it', u);
    if (isSquad(u)) orderDefend(w, u, u.x, u.y);
    return;
  }
  const d = Math.hypot(c.x - u.x, c.y - u.y);
  if (d < (isSquad(u) ? ESCORT_NEAR_M : VEHICLE_ESCORT_NEAR_M)) return;
  if (isSquad(u)) orderDefend(w, u, c.x, c.y);
  else orderVehicle(w, u, c.x, c.y);
}

function scout(w: World, u: Unit): void {
  const busy = isSquad(u) ? u.ordered || u.mode !== 'hold' : u.path !== null;
  if (busy) return;
  const target = unexploredNear(w, u);
  if (!target) {
    u.scouting = false;
    w.say('info', 'info', 'Scouting done: no unexplored ground left nearby', u);
    return;
  }
  if (isSquad(u)) orderDefend(w, u, target.x, target.y);
  else if (!orderVehicle(w, u, target.x, target.y)) u.scouting = false;
}

/** The nearest unexplored open ground, searched in widening rings. */
function unexploredNear(w: World, from: Point): Point | null {
  const { grid } = w;
  for (let r = SCOUT_STEP_M * 2; r <= SCOUT_MAX_M; r += SCOUT_STEP_M) {
    for (let k = 0; k < SCOUT_DIRECTIONS; k++) {
      const a = (k / SCOUT_DIRECTIONS) * Math.PI * 2;
      const cell = grid.cellAt(from.x + Math.cos(a) * r, from.y + Math.sin(a) * r);
      if (cell < 0 || !grid.inZone(cell) || w.explored[cell] || !grid.open(cell)) continue;
      return { x: grid.centreX(cell), y: grid.centreY(cell) };
    }
  }
  return null;
}

/** Orders stops so each is the nearest to the last: a short round without solving the full tour. */
function nearestChain(from: Point, stops: Point[]): Point[] {
  const left = [...stops];
  const out: Point[] = [];
  let at = from;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (Math.hypot(left[i].x - at.x, left[i].y - at.y) < Math.hypot(left[best].x - at.x, left[best].y - at.y)) best = i;
    at = left.splice(best, 1)[0];
    out.push(at);
  }
  return out;
}
