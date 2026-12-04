import { STANDING } from './config.ts';
import type { World, Zombie } from './world.ts';

/** A zombie destroyed outright (run over, blown up): counts as a kill like a shot one. */
/** Chance a zombie put down in sight yields a usable sample for cure research. */
const SAMPLE_CHANCE = 0.08;

export function killZombie(w: World, z: Zombie): void {
  if (z.dead) return;
  z.dead = true;
  w.stats.kills++;
  if (!z.visible) return;
  w.gainStanding(STANDING.kill, 'kills');
  if (w.rng.next() < SAMPLE_CHANCE) w.samples++;
}

export function fire(w: World, x: number, y: number, target: Zombie, accuracy: number): void {
  const hit = w.rng.next() < accuracy;
  if (hit) {
    target.hp -= 1;
    if (target.hp <= 0) killZombie(w, target);
  }
  const spread = hit ? 0 : 2;
  w.shots.push({
    x0: x,
    y0: y,
    x1: target.x + w.rng.range(-spread, spread),
    y1: target.y + w.rng.range(-spread, spread),
    hit,
    age: 0,
  });
}
