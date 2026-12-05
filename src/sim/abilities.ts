import { pointInPolygon } from '../map/geom.ts';
import { ABILITY } from './config.ts';
import { relievePanic } from './panic.ts';
import { isUnlocked, type UnlockId } from './unlocks.ts';
import type { Home, World } from './world.ts';

export type AbilityId = 'radio' | 'vaccinate';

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

/** A polygon's homes, for orders that work on an area. */
export const homesIn = (w: World, polygon: [number, number][]) => w.homes.filter((h) => h.active && pointInPolygon(h.x, h.y, polygon));
