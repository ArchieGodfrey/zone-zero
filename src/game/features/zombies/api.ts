import type { World } from '../../core/world.ts';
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
