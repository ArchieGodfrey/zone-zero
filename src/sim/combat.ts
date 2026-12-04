import { STANDING } from './config.ts';
import type { World, Zombie } from './world.ts';

export function fire(w: World, x: number, y: number, target: Zombie, accuracy: number): void {
  const hit = w.rng.next() < accuracy;
  if (hit) {
    target.hp -= 1;
    if (target.hp <= 0) {
      target.dead = true;
      w.stats.kills++;
      if (target.visible) w.gainStanding(STANDING.kill, 'kills');
    }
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
