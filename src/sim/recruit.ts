import { RECRUIT } from './config.ts';
import { openDoor } from './homes.ts';
import type { Civilian, Home, World } from './world.ts';

/** Whether any of your units is close enough to talk to people at a spot. */
export function inContact(w: World, at: { x: number; y: number }): boolean {
  const near = (u: { x: number; y: number; dead: boolean }) => !u.dead && Math.hypot(u.x - at.x, u.y - at.y) <= RECRUIT.contactRadius;
  return w.squads.some((s) => !s.inside && near(s)) || w.vehicles.some(near) || w.crews.some(near);
}

/**
 * Asks survivors to join you. Anyone in contact with one of your units agrees and sets out for your
 * nearest settlement with room; escort them and they arrive. Carriers come too, unknowingly: a
 * settlement that screens arrivals catches them at the door.
 */
export function invite(w: World, homes: Home[], civilians: Civilian[]): number {
  let n = 0;
  for (const h of homes) {
    if (!h.active || h.breached || h.sealed || !w.explored[h.cell] || !inContact(w, h)) continue;
    const people = h.residents + h.incubating.length;
    const door = openDoor(w, h.doors);
    if (people === 0 || door < 0) continue;
    for (let i = 0; i < h.residents; i++) {
      const p = w.pointIn(door);
      w.spawnCivilian(p.x, p.y, 'shelter');
    }
    for (const t of h.incubating) {
      const p = w.pointIn(door);
      w.spawnCivilian(p.x, p.y, 'shelter').incubation = t;
    }
    h.residents = 0;
    h.incubating = [];
    n += people;
  }
  for (const c of civilians) {
    if (c.dead || c.intent === 'shelter' || !inContact(w, c)) continue;
    c.intent = 'shelter';
    c.targetShelter = -1;
    n++;
  }
  if (n > 0) w.say('info', 'good', `${n} ${n === 1 ? 'survivor agrees' : 'survivors agree'} to join you`);
  else w.say('info', 'warn', 'Nobody to talk to: send a unit to them first');
  return n;
}
