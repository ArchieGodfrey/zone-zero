import { AUTHORITY, DEFENCE, VIRUS } from './config.ts';
import type { World, Zombie } from './world.ts';

/** A zombie destroyed outright (run over, blown up): counts as a kill like a shot one. */
/** Chance a zombie put down in sight yields a usable sample for cure research. */
const SAMPLE_CHANCE = 0.08;

export function killZombie(w: World, z: Zombie): void {
  if (z.dead) return;
  z.dead = true;
  w.stats.kills++;
  // An abomination bursts: what was inside it runs.
  if (z.boss) {
    for (let i = 0; i < DEFENCE.boss.runners; i++) {
      const r = w.spawnZombie(z.x + w.rng.range(-2, 2), z.y + w.rng.range(-2, 2));
      r.speed *= VIRUS.runnerSpeed;
    }
  }
  if (!z.visible) return;
  w.gainAuthority(AUTHORITY.kill, 'kills');
  if (w.rng.next() < SAMPLE_CHANCE) w.samples++;
}

export function fire(w: World, x: number, y: number, target: Zombie, accuracy: number, damage = 1): void {
  const hit = w.rng.next() < accuracy;
  if (hit) {
    target.hp -= damage;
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
