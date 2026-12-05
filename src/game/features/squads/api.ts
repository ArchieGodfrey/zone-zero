import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { SQUADS } from './config.ts';
import type { Squad } from './types.ts';

/** A squad at the command post, sent to hold a spot or to hunt a district. */
export function createSquad(w: World, post: Point, hunt: number | null = null): Squad {
  const s: Squad = {
    id: w.newId(),
    x: w.city.hq.x,
    y: w.city.hq.y,
    dead: false,
    hp: SQUADS.hp,
    cooldown: 0,
    heading: 0,
    post: { ...post },
    hunt,
    path: null,
    pathAt: 0,
    plannedAt: -Infinity,
  };
  w.squads.list.push(s);
  return s;
}

export function squadNear(w: World, p: Point, range: number): Squad | undefined {
  let best: Squad | undefined;
  let bestD = range;
  for (const s of w.squads.list) {
    if (s.dead) continue;
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d <= bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

export function damageSquad(w: World, s: Squad, damage: number): void {
  s.hp -= damage;
  if (s.hp > 0 || s.dead) return;
  s.dead = true;
  w.say('squad', 'danger', `A squad was overrun ${w.places.describe(s.x, s.y)}`, s);
}
