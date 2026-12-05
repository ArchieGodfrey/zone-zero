import { ARMY, CAMPAIGN, COUNCILS } from './config.ts';
import { createSquad } from './squads.ts';
import { heldWards } from './wards.ts';
import type { Council, CouncilRequest, World } from './world.ts';

const DAY_S = 720;
const SIDES = ['north', 'east', 'south', 'west'] as const;

export type HelpId = keyof typeof COUNCILS.help;

export const HELP_TEXT: Record<HelpId, { name: string; effect: string }> = {
  convoy: { name: 'Supply convoy', effect: `${COUNCILS.help.convoy.supplies.supplies} supplies and ${COUNCILS.help.convoy.supplies.ammo} ammo at the command post` },
  squad: { name: 'Loaned squad', effect: `An experienced squad at the command post for ${COUNCILS.help.squad.seconds / 60} min` },
};

/** The neighbouring councils, one to a side of the map, each with a first request. */
export function createCouncils(w: World): void {
  w.councils = COUNCILS.names.slice(0, COUNCILS.count).map((name, k) => ({ id: k, name, side: SIDES[k % 4], favour: 0, request: null, met: 0 }));
  for (const c of w.councils) c.request = newRequest(w);
}

function newRequest(w: World): CouncilRequest {
  const deadline = w.t + COUNCILS.deadlineDays * DAY_S;
  const kind = w.rng.pick(['supplies', 'wards', 'contain'] as const);
  if (kind === 'supplies') return { kind, amount: COUNCILS.supplies + COUNCILS.suppliesPerDay * w.stage, deadline };
  if (kind === 'wards') return { kind, count: Math.min(w.wards.length, heldWards(w).length + 1), deadline };
  return { kind, count: 1, since: w.outbreaks.filter((o) => o.contained).length, deadline };
}

export function describeRequest(w: World, r: CouncilRequest): string {
  if (r.kind === 'supplies') return `Send ${r.amount} supplies`;
  if (r.kind === 'wards') return `Hold ${r.count} ward${r.count === 1 ? '' : 's'} (${heldWards(w).length} now)`;
  return `Contain an outbreak (${w.outbreaks.filter((o) => o.contained).length - r.since} so far)`;
}

function meet(w: World, c: Council): void {
  c.favour += COUNCILS.favourPerRequest;
  c.met++;
  w.favourEarned += COUNCILS.favourPerRequest;
  w.gainAuthority(COUNCILS.authorityPerRequest, 'objectives');
  w.say('secured', 'good', `${c.name} council thanks you: +${COUNCILS.favourPerRequest} favour`);
  c.request = newRequest(w);
}

/** Sends what a supplies request asks for, if the command post has it. */
export function sendSupplies(w: World, c: Council): boolean {
  const r = c.request;
  if (r?.kind !== 'supplies' || !w.spend({ supplies: r.amount }, `${c.name}'s request`)) return false;
  meet(w, c);
  return true;
}

/** Once a second: requests met by holding or containing are thanked; lapsed ones cost favour. */
export function updateCouncils(w: World): void {
  if (w.ticks % 20 !== 0) return;
  for (const c of w.councils) {
    const r = c.request;
    if (!r) continue;
    const met =
      (r.kind === 'wards' && heldWards(w).length >= r.count) || (r.kind === 'contain' && w.outbreaks.filter((o) => o.contained).length - r.since >= r.count);
    if (met) {
      meet(w, c);
      continue;
    }
    if (w.t >= r.deadline) {
      c.favour = Math.max(0, c.favour - COUNCILS.favourLostOnLapse);
      w.say('info', 'warn', `${c.name} council's request lapsed`);
      c.request = newRequest(w);
    }
  }
}

export function canCallHelp(c: Council, id: HelpId): boolean {
  return c.favour >= COUNCILS.help[id].favour;
}

export function callHelp(w: World, c: Council, id: HelpId): boolean {
  if (!canCallHelp(c, id)) return false;
  c.favour -= COUNCILS.help[id].favour;
  if (id === 'convoy') {
    w.gain(COUNCILS.help.convoy.supplies);
    w.say('army', 'good', `A convoy from ${c.name} has reached the command post`, w.hq);
  } else {
    const s = createSquad(w, w.hq.x, w.hq.y);
    s.elite = true;
    s.hp = ARMY.guard.hp;
    s.leavesAt = w.t + COUNCILS.help.squad.seconds;
    w.say('army', 'good', `${c.name} has loaned you a squad`, w.hq);
  }
  return true;
}

/** The relief column's day: earlier the more favour the councils owe you, never before day 6. */
export const reliefDay = (w: World) =>
  Math.max(CAMPAIGN.reliefEarliest, CAMPAIGN.reliefDay - Math.floor(w.favourEarned / COUNCILS.favourPerReliefDay) - w.mods.reliefEarlier);
