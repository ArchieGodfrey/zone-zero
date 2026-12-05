import { CLEAR, AUTHORITY } from './config.ts';
import { maxHp, refreshAccepting } from './shelters.ts';
import { orderDefend } from './squads.ts';
import { claimLandmark } from './landmarks.ts';
import { grantForBuilding, taughtBy } from './unlocks.ts';
import type { Shelter, Squad, World } from './world.ts';

/** How long one squad takes to clear a building: bigger buildings take longer. */
export const clearSeconds = (s: Shelter) => CLEAR.baseSeconds + s.capacity * CLEAR.perPlace;

/** The door a squad goes in by: the nearest open one. */
function doorFor(w: World, s: Shelter, from: { x: number; y: number }): number {
  const open = s.doors.filter((d) => w.grid.open(d));
  const doors = open.length ? open : s.doors;
  return doors.reduce((a, b) => (Math.hypot(w.grid.centreX(a) - from.x, w.grid.centreY(a) - from.y) <= Math.hypot(w.grid.centreX(b) - from.x, w.grid.centreY(b) - from.y) ? a : b));
}

/**
 * Sends a squad to clear a building: it walks to a door, goes in and searches it room by room.
 * When it comes out the building is secured: it teaches what it can, and any carriers hiding inside
 * have been found. An overrun building cleared this way is reclaimed.
 */
export function orderClear(w: World, squad: Squad, s: Shelter): boolean {
  if (!s.active || s.secured) return false;
  const door = doorFor(w, s, squad);
  if (!orderDefend(w, squad, w.grid.centreX(door), w.grid.centreY(door))) return false;
  squad.mission = { kind: 'clear', shelterId: s.id };
  squad.route = null;
  squad.queue = [];
  return true;
}

export function updateClearing(w: World, dt: number): void {
  for (const q of w.squads) {
    if (q.dead || q.mission.kind !== 'clear') continue;
    const s = w.shelters[q.mission.shelterId];
    if (!s || s.secured) {
      leave(q, s);
      continue;
    }
    if (!q.inside) {
      // Arrived at the door: in they go.
      const atDoor = !q.ordered && Math.hypot(q.postX - q.x, q.postY - q.y) < CLEAR.doorReach;
      if (atDoor) {
        q.inside = true;
        s.discovered = true;
        w.say('info', 'info', `A squad has gone in to clear ${s.name}`, s);
      }
      continue;
    }
    s.securedFor += dt;
    search(w, s, dt);
    if (s.securedFor >= clearSeconds(s)) secure(w, s);
  }
}

/** Searching room by room turns up carriers hiding among the people inside. */
function search(w: World, s: Shelter, dt: number): void {
  for (let i = s.incubating.length - 1; i >= 0; i--) {
    if (w.rng.next() >= CLEAR.findPerSec * dt) continue;
    s.incubating.splice(i, 1);
    w.stats.quarantined++;
    w.samples++;
    w.gainAuthority(AUTHORITY.quarantined, 'quarantines');
    w.say('info', 'good', `A carrier was found and isolated inside ${s.name}`, s);
  }
}

function secure(w: World, s: Shelter): void {
  s.secured = true;
  if (s.overrun) {
    s.overrun = false;
    s.hp = maxHp(w, s) * CLEAR.reclaimHp;
    refreshAccepting(w, s);
  }
  const teaches = taughtBy(s.kind).some((id) => !w.unlocks.has(id) && !w.pendingUnlocks.has(id));
  w.say(teaches ? 'secured' : 'info', 'good', `${s.name} cleared and secured`, s);
  grantForBuilding(w, s.kind, s.name);
  claimLandmark(w, s);
  for (const q of w.squads) if (!q.dead && q.mission.kind === 'clear' && q.mission.shelterId === s.id) leave(q, s);
}

/** Out of the door and holding beside it. */
function leave(q: Squad, s: Shelter | undefined): void {
  q.inside = false;
  q.mission = { kind: 'defend' };
  q.ordered = false;
  q.mode = 'hold';
  if (s) {
    q.postX = q.x;
    q.postY = q.y;
  }
}
