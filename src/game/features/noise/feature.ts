import type { Feature } from '../../core/feature.ts';

/** Gunfire, blasts and sirens: for as long as each lasts, the dead within earshot go to it instead of to a door. */
export const noise: Feature = {
  name: 'noise',
  init(w) {
    w.noise = { list: [] };
  },
  tick(w) {
    if (w.noise.list.some((n) => n.until <= w.t)) w.noise.list = w.noise.list.filter((n) => n.until > w.t);
  },
};
