import { ARMY, CLOCK, PANIC, SQUAD, STANDING } from './config.ts';
import { breachHomeBy } from './homes.ts';
import { headline } from './narrative.ts';
import { addPanic } from './panic.ts';
import { createSquad } from './squads.ts';
import type { World } from './world.ts';

export type RequestId = keyof typeof ARMY;

export const REQUESTS: Record<RequestId, { name: string; description: string; targeted: boolean }> = {
  drone: { name: 'Recon drone', description: `Reveals a ${ARMY.drone.radius} m radius for ${ARMY.drone.seconds} s`, targeted: true },
  airdrop: { name: 'Supply drop', description: 'Materials, rations, ammo and medicine flown to HQ', targeted: false },
  medics: { name: 'Medical team', description: `+${ARMY.medics.medicine} medicine; every shelter treats the infected for ${ARMY.medics.seconds / 60} min`, targeted: false },
  guard: { name: 'National Guard', description: `${ARMY.guard.squads} elite squads for ${ARMY.guard.seconds / 60} min`, targeted: true },
  strike: { name: 'Air strike', description: `Destroys everything within ${ARMY.strike.radius} m after ${ARMY.strike.delay} s, including people`, targeted: true },
};

/** Your 1-based place in the national priority list. */
export function rank(w: World): number {
  return 1 + w.rivals.filter((r) => r.standing > w.standing).length;
}

export type RequestCheck = { ok: true } | { ok: false; reason: string };

/** Requests can be made from this day index (0 is day 1). */
const ARMY_FROM_STAGE = 1;

export function canRequest(w: World, id: RequestId): RequestCheck {
  const spec = ARMY[id];
  if (!w.canAct) return { ok: false, reason: 'not now' };
  // Word of the outbreak takes a day to reach the people who can send help.
  if (w.stage < ARMY_FROM_STAGE) return { ok: false, reason: 'reaches the Army from day 2: your reports are still on their way' };
  if (rank(w) > spec.rank) return { ok: false, reason: `needs national priority #${spec.rank} or better` };
  if (w.standing < spec.cost) return { ok: false, reason: `needs ${spec.cost} standing` };
  const ready = w.requestReadyAt[id] ?? -Infinity;
  if (w.t < ready) return { ok: false, reason: `available again in ${Math.ceil(ready - w.t)} s` };
  return { ok: true };
}

export function request(w: World, id: RequestId, x = w.hq.x, y = w.hq.y): boolean {
  const check = canRequest(w, id);
  if (!check.ok) {
    w.say('army', 'warn', `The Army declined: ${REQUESTS[id].name} ${check.reason}`);
    return false;
  }
  const spec = ARMY[id];
  w.gainStanding(-spec.cost, 'requests');
  w.requestReadyAt[id] = w.t + spec.cooldown;
  const where = w.places.describe(x, y);
  switch (id) {
    case 'drone':
      w.reveals.push({ x, y, radius: ARMY.drone.radius, until: w.t + ARMY.drone.seconds });
      w.say('army', 'info', `Recon drone over ${where.replace(/^(at|on|in) /, '')}`, { x, y });
      break;
    case 'airdrop':
      w.gain(ARMY.airdrop.supplies);
      w.say('army', 'good', 'Supply drop received at the command post', w.hq);
      break;
    case 'medics':
      w.stock.medicine += ARMY.medics.medicine;
      w.medicsUntil = w.t + ARMY.medics.seconds;
      w.say('army', 'good', 'An Army medical team is treating the infected at every shelter');
      break;
    case 'guard':
      deployGuard(w, x, y);
      w.say('army', 'good', `National Guard deployed ${where}`, { x, y });
      break;
    case 'strike':
      w.strikes.push({ x, y, at: w.t + ARMY.strike.delay });
      w.say('army', 'danger', `Air strike inbound ${where} in ${ARMY.strike.delay} seconds. Clear the area!`, { x, y });
      break;
  }
  return true;
}

const HISTORY_LIMIT = 120;

export function updateArmy(w: World, dt: number): void {
  const hours = (dt * CLOCK.minutesPerSecond) / 60;
  for (const r of w.rivals) r.standing += r.rate * hours;
  const hour = Math.floor((w.t * CLOCK.minutesPerSecond) / 60);
  const last = w.standingHistory[w.standingHistory.length - 1];
  if (!last || last.hour < hour) {
    w.standingHistory.push({ hour, you: w.standing, rivals: w.rivals.map((r) => r.standing) });
    if (w.standingHistory.length > HISTORY_LIMIT) w.standingHistory.shift();
  }
  for (const s of w.squads) {
    if (s.elite && !s.dead && w.t >= s.leavesAt) {
      s.dead = true;
      w.say('army', 'info', 'The National Guard have been recalled');
    }
  }
  const due = w.strikes.filter((s) => w.t >= s.at);
  if (due.length === 0) return;
  w.strikes = w.strikes.filter((s) => w.t < s.at);
  for (const s of due) detonate(w, s.x, s.y);
}

function deployGuard(w: World, x: number, y: number): void {
  const centre = w.grid.nearestOpen(w.grid.cellAt(x, y), 20);
  if (centre < 0) return;
  for (let i = 0; i < ARMY.guard.squads; i++) {
    const p = w.pointIn(centre);
    const s = createSquad(w, p.x + (i - 1) * 4, p.y);
    s.elite = true;
    s.hp = ARMY.guard.hp;
    s.leavesAt = w.t + ARMY.guard.seconds;
    s.magazine = SQUAD.magazine;
  }
}

function detonate(w: World, x: number, y: number): void {
  const r = ARMY.strike.radius;
  let zombies = 0;
  let people = 0;
  for (const z of w.zombies) {
    if (!z.dead && Math.hypot(z.x - x, z.y - y) <= r) {
      z.dead = true;
      zombies++;
    }
  }
  for (const c of w.civilians) {
    if (!c.dead && Math.hypot(c.x - x, c.y - y) <= r) {
      c.dead = true;
      people++;
    }
  }
  for (const h of w.homes) {
    if (h.active && !h.breached && Math.hypot(h.x - x, h.y - y) <= ARMY.strike.homeRadius) people += breachHomeBy(w, h);
  }
  const { grid } = w;
  const cr = Math.ceil(r / 3);
  const cx = Math.floor(x / 3);
  const cy = Math.floor(y / 3);
  for (let dy = -cr; dy <= cr; dy++) {
    for (let dx = -cr; dx <= cr; dx++) {
      const i = (cy + dy) * grid.w + cx + dx;
      if (i >= 0 && i < grid.barricade.length && dx * dx + dy * dy <= cr * cr) grid.barricade[i] = 0;
    }
  }
  w.barricadesChanged();
  w.stats.kills += zombies;
  w.stats.strikeCasualties += people;
  w.gainStanding(people * STANDING.strikeCivilian, 'strikes');
  addPanic(w, PANIC.shelterOverrun * 1.5, 'strike');
  w.reveals.push({ x, y, radius: r * 1.5, until: w.t + 10 });
  w.say('army', people > 0 ? 'danger' : 'good', `Air strike ${w.places.describe(x, y)}: ${zombies} infected destroyed${people > 0 ? `, ${people} civilians killed` : ''}`, { x, y });
  if (people > 0) headline(w, 'strike', w.places.describe(x, y));
}
