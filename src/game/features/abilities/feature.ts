import type { Feature } from '../../core/feature.ts';
import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { spendAuthority } from '../measures/api.ts';
import { createSquad, damageSquad } from '../squads/api.ts';
import { damageZombie } from '../zombies/api.ts';
import { ABILITIES, BARRICADE, SIREN, STRIKE } from './config.ts';
import { canUse } from './queries.ts';
import type { AbilityId } from './types.ts';

/**
 * Tools used straight on the map: drop a squad, sound a siren to pull the dead somewhere, call a
 * strike on a spot, or draw a barricade across a street.
 */
export const abilities: Feature = {
  name: 'abilities',
  init(w) {
    w.abilities = { readyAt: { squad: 0, siren: 0, strike: 0, barricade: 0 }, strikes: [], sirens: [], barricadeVersion: 0, killed: 0 };
  },
  tick(w) {
    const st = w.abilities;
    st.sirens = st.sirens.filter((s) => s.until > w.t);
    const due = st.strikes.filter((s) => s.at <= w.t);
    if (due.length === 0) return;
    st.strikes = st.strikes.filter((s) => s.at > w.t);
    for (const s of due) land(w, s);
  },
};

function use(w: World, id: AbilityId, units = 1): boolean {
  const check = canUse(w, id, units);
  if (!check.ok) {
    w.say('ability', 'warn', check.why);
    return false;
  }
  if (!spendAuthority(w, ABILITIES[id].cost * units, ABILITIES[id].name)) return false;
  w.abilities.readyAt[id] = w.t + ABILITIES[id].cooldown;
  return true;
}

export function dropSquad(w: World, at: Point): boolean {
  const cell = w.grid.nearestOpen(w.grid.cellAt(at.x, at.y), 8);
  if (cell < 0 || !use(w, 'squad')) return false;
  createSquad(w, { x: w.grid.centreX(cell), y: w.grid.centreY(cell) });
  return true;
}

export function soundSiren(w: World, at: Point): boolean {
  if (!use(w, 'siren')) return false;
  w.abilities.sirens.push({ x: at.x, y: at.y, until: w.t + SIREN.seconds });
  for (const z of w.zombies.list) {
    if (z.dead || Math.hypot(z.x - at.x, z.y - at.y) > SIREN.radius) continue;
    z.target = null;
    z.path = null;
  }
  w.say('ability', 'info', `Siren sounding ${w.places.describe(at.x, at.y)}`, at);
  return true;
}

export function callStrike(w: World, at: Point): boolean {
  if (!use(w, 'strike')) return false;
  w.abilities.strikes.push({ x: at.x, y: at.y, at: w.t + STRIKE.delay });
  w.say('ability', 'warn', `Strike called ${w.places.describe(at.x, at.y)}: ${STRIKE.delay} seconds`, at);
  return true;
}

/** Everything within the blast dies: the dead, squads, and the people in the homes there. */
function land(w: World, s: Point): void {
  const near = (p: Point) => Math.hypot(p.x - s.x, p.y - s.y) <= STRIKE.radius;
  let zombies = 0;
  for (const z of w.zombies.list) {
    if (z.dead || !near(z)) continue;
    damageZombie(w, z, Infinity);
    zombies++;
  }
  for (const q of w.squads.list) if (!q.dead && near(q)) damageSquad(w, q, Infinity);
  let people = 0;
  const hit = new Set<number>();
  for (const h of w.city.homes) {
    if (!near(h) || h.residents + h.infected === 0) continue;
    people += h.residents + h.infected;
    h.residents = 0;
    h.infected = 0;
    hit.add(h.district);
  }
  for (const d of hit) {
    const m = w.measures.byDistrict[d];
    m.trust = Math.max(0, m.trust - STRIKE.trust);
  }
  w.abilities.killed += people;
  w.say('ability', people > 0 ? 'danger' : 'good', `Strike ${w.places.describe(s.x, s.y)}: ${zombies} of the dead${people > 0 ? `, and ${people} people with them` : ''}`, s);
}

/** Barricades every open street cell on a line; stops at the first that is no street. */
export function buildBarricade(w: World, from: Point, to: Point): boolean {
  const cells = lineCells(w, from, to).filter((c) => w.grid.open(c) && w.city.homeDoorOf[c] < 0 && w.city.shelterDoorOf[c] < 0);
  if (cells.length === 0 || !use(w, 'barricade', cells.length)) return false;
  for (const c of cells) w.grid.barricade[c] = BARRICADE.hp;
  w.abilities.barricadeVersion++;
  return true;
}

function lineCells(w: World, from: Point, to: Point): number[] {
  const out: number[] = [];
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 1.5);
  for (let k = 0; k <= steps && out.length < BARRICADE.maxCells; k++) {
    const c = w.grid.cellAt(from.x + ((to.x - from.x) * k) / Math.max(1, steps), from.y + ((to.y - from.y) * k) / Math.max(1, steps));
    if (c >= 0 && out[out.length - 1] !== c) out.push(c);
  }
  return out;
}
