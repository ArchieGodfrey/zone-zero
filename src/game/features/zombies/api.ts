import { distance } from '../../core/movement.ts';
import type { World } from '../../core/world.ts';
import { hasRoom, headcount } from '../city/queries.ts';
import { isCutOff } from '../measures/queries.ts';
import { virusMod } from '../virus/queries.ts';
import { ZOMBIES } from './config.ts';
import type { Zombie } from './types.ts';

export function spawnZombie(w: World, x: number, y: number): Zombie {
  const z: Zombie = {
    id: w.newId(),
    x,
    y,
    dead: false,
    hp: ZOMBIES.hp * virusMod(w, 'zombieHp'),
    speed: w.rng.range(...ZOMBIES.speed),
    cooldown: 0,
    heading: w.rng.next() * Math.PI * 2,
    target: null,
    path: null,
    pathAt: 0,
    heard: 0,
    goal: -1,
    movedAt: w.t,
  };
  w.zombies.list.push(z);
  return z;
}

export function damageZombie(w: World, z: Zombie, damage: number): void {
  if (z.dead) return;
  z.hp -= damage;
  if (z.hp > 0) return;
  z.dead = true;
  w.zombies.killed++;
}

export const liveZombies = (w: World) => w.zombies.list.filter((z) => !z.dead);

/**
 * Sends people fleeing a break-in to the nearest shelters with room that they can get to: inside a
 * cut-off district, only its own. Returns how many got there.
 */
export function flee(w: World, from: { x: number; y: number }, n: number, district: number): number {
  let left = n;
  const shut = isCutOff(w, w.city.districts[district]);
  const reachable = (s: { district: number }) => (shut ? s.district === district : s.district === district || !isCutOff(w, w.city.districts[s.district]));
  const open = w.city.shelters.filter((s) => hasRoom(s) && reachable(s)).sort((a, b) => distance(a, from) - distance(b, from));
  for (const s of open) {
    if (left <= 0) break;
    const k = Math.min(left, s.capacity - headcount(s));
    s.occupants += k;
    left -= k;
  }
  return n - left;
}
