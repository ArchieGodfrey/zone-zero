import { CELL, ROAD, WATER } from '../map/grid.ts';
import { pointInPolygon } from '../map/geom.ts';
import { ABILITY, BARRICADE } from './config.ts';
import { addJob } from './logistics.ts';
import { addPanic, relievePanic } from './panic.ts';
import { completeStructure } from './structures.ts';
import { isUnlocked, type UnlockId } from './unlocks.ts';
import type { Home, Shelter, Speciality, World } from './world.ts';

export type AbilityId = 'radio' | 'fireworks' | 'firebreak' | 'closeBridge' | 'vaccinate';

/** Whether an ability is unlocked and off cooldown; says why not if `say`. */
export function ready(w: World, id: AbilityId, say = true): boolean {
  if (!isUnlocked(w, id as UnlockId)) return false;
  const at = w.cooldowns.get(id) ?? 0;
  if (at <= w.t) return true;
  if (say) w.say('info', 'warn', `Not ready yet: ${Math.ceil(at - w.t)} s`);
  return false;
}

function use(w: World, id: AbilityId, what: string): boolean {
  if (!ready(w, id) || !w.spend(ABILITY[id].cost, what)) return false;
  w.cooldowns.set(id, w.t + ABILITY[id].cooldown);
  return true;
}

export function radioBroadcast(w: World): boolean {
  if (!use(w, 'radio', 'a broadcast')) return false;
  relievePanic(w, ABILITY.radio.relief, 'radio');
  w.say('info', 'good', 'A calm message goes out on every channel');
  return true;
}

/** A short, loud lure anywhere: a siren with no building, that also frightens people. */
export function fireworks(w: World, x: number, y: number): boolean {
  const cell = w.grid.nearestOpen(w.grid.cellAt(x, y), 4);
  if (cell < 0 || !use(w, 'fireworks', 'fireworks')) return false;
  const s = completeStructure(w, 'siren', cell);
  s.until = w.t + ABILITY.fireworks.seconds;
  s.building = -2;
  addPanic(w, ABILITY.fireworks.panic, 'fireworks');
  return true;
}

/** A crew walks out and knocks down the home at a point. */
export function firebreak(w: World, home: Home | undefined): boolean {
  if (!home || !home.active || home.demolished) return false;
  if (w.jobs.some((j) => j.kind === 'firebreak' && j.hp === home.id)) return false;
  const door = home.doors.find((d) => w.grid.open(d)) ?? home.doors[0];
  if (door === undefined || !use(w, 'firebreak', 'a firebreak')) return false;
  addJob(w, 'firebreak', [door], home.id);
  return true;
}

/**
 * Walls off the bridge nearest a point: every road cell with water close on both sides, in a
 * fortified barricade order a crew builds.
 */
export function closeBridge(w: World, x: number, y: number): boolean {
  if (!ready(w, 'closeBridge')) return false;
  const { grid } = w;
  const r = Math.ceil(ABILITY.closeBridge.searchRadius / CELL);
  const cx = Math.floor(x / CELL);
  const cy = Math.floor(y / CELL);
  const cells: number[] = [];
  for (let gy = cy - r; gy <= cy + r; gy++) {
    for (let gx = cx - r; gx <= cx + r; gx++) {
      if (gx < 2 || gy < 2 || gx >= grid.w - 2 || gy >= grid.h - 2) continue;
      const i = gy * grid.w + gx;
      if (grid.terrain[i] !== ROAD || !grid.inZone(i)) continue;
      const water = (dx: number, dy: number) => grid.terrain[(gy + dy) * grid.w + gx + dx] === WATER;
      const across = (water(-1, 0) || water(-2, 0)) && (water(1, 0) || water(2, 0));
      const along = (water(0, -1) || water(0, -2)) && (water(0, 1) || water(0, 2));
      if (across || along) cells.push(i);
    }
  }
  if (cells.length === 0) {
    w.say('info', 'warn', 'No bridge there');
    return false;
  }
  const cost = { materials: (ABILITY.closeBridge.cost.materials ?? 0) * cells.length };
  if (!w.spend(cost, 'closing the bridge')) return false;
  addJob(w, 'barricade', cells, Math.min(255, Math.round(BARRICADE.hp * 2 * w.mods.barricadeHp)));
  w.say('info', 'info', `A crew is on its way to close the bridge ${w.places.describe(x, y)}`, { x, y });
  return true;
}

/** Everyone in a circle becomes immune: homes and people on the street. */
export function vaccinate(w: World, x: number, y: number): boolean {
  if (!use(w, 'vaccinate', 'vaccines')) return false;
  const r = ABILITY.vaccinate.radius;
  let n = 0;
  for (const h of w.homes) {
    if (!h.active || h.breached || Math.hypot(h.x - x, h.y - y) > r) continue;
    h.immune = true;
    n += h.residents;
  }
  for (const c of w.civilians) {
    if (c.dead || c.incubation >= 0 || Math.hypot(c.x - x, c.y - y) > r) continue;
    c.immune = true;
    n++;
  }
  w.say('info', 'good', `${n} people vaccinated ${w.places.describe(x, y)}`, { x, y });
  return true;
}

export function setCurfew(w: World, on: boolean): boolean {
  if (!isUnlocked(w, 'curfew') || w.curfew === on) return false;
  w.curfew = on;
  w.say('info', 'info', on ? 'A night curfew is in force: after dark, everyone indoors' : 'The curfew has been lifted');
  return true;
}

export function sealHome(w: World, h: Home): boolean {
  if (!isUnlocked(w, 'sealHome') || !h.active || h.breached || h.sealed) return false;
  h.sealed = true;
  w.say('info', 'warn', `A home ${w.places.describe(h.x, h.y)} has been sealed`, h);
  return true;
}

export function specialise(w: World, s: Shelter, role: Speciality): boolean {
  if (!isUnlocked(w, 'specialise') || s.speciality || !s.active || s.overrun) return false;
  s.speciality = role;
  if (role === 'quarantine') s.screening = true;
  w.say('info', 'good', `${s.name} is now a ${SPECIALITY_TEXT[role].name.toLowerCase()}`, s);
  return true;
}

export const SPECIALITY_TEXT: Record<Speciality, { name: string; effect: string }> = {
  barracks: { name: 'Barracks', effect: 'Squads nearby heal three times as fast, and it counts as a base' },
  workshop: { name: 'Workshop', effect: 'Produces 50% more' },
  quarantine: { name: 'Quarantine ward', effect: 'Screens arrivals, and anyone who turns inside is contained (a sample for research)' },
};

/** A polygon's homes, for orders that work on an area. */
export const homesIn = (w: World, polygon: [number, number][]) => w.homes.filter((h) => h.active && pointInPolygon(h.x, h.y, polygon));
