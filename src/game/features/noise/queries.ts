import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import type { Noise } from './types.ts';

/** The nearest noise loud enough to be heard from `p`, among those `accept` allows. */
export function heardFrom(w: World, p: Point, accept: (n: Noise) => boolean = () => true): Noise | undefined {
  let best: Noise | undefined;
  let bestD = Infinity;
  for (const n of w.noise.list) {
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    if (d <= n.radius && d < bestD && accept(n)) {
      best = n;
      bestD = d;
    }
  }
  return best;
}
