import type { World } from '../../core/world.ts';
import { NOISE } from './config.ts';
import type { Noise, NoiseKind } from './types.ts';

/** Makes a noise, or keeps one going if its source is still making it nearby. */
export function makeNoise(w: World, kind: NoiseKind, x: number, y: number, source = -1): Noise {
  const spec = NOISE.kinds[kind];
  const same = source >= 0 ? w.noise.list.find((n) => n.kind === kind && n.source === source) : undefined;
  if (same && Math.hypot(same.x - x, same.y - y) < NOISE.moveM) {
    same.until = w.t + spec.seconds;
    return same;
  }
  if (same) same.until = w.t;
  const n: Noise = { id: w.newId(), kind, x, y, radius: spec.radius, from: w.t, until: w.t + spec.seconds, source };
  w.noise.list.push(n);
  return n;
}
