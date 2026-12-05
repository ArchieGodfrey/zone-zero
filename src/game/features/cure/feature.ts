import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { trueInfection } from '../infection/queries.ts';
import { CURE } from './config.ts';
import { fundingCost, researchRate } from './queries.ts';

/**
 * The way out: hospitals in districts under control research a cure, which authority can speed
 * up. Once ready it reaches the worst-hit districts first, one at a time; the infected there
 * recover and nobody there turns any more.
 */
export const cure: Feature = {
  name: 'cure',
  init(w) {
    w.cure = { research: 0, cured: w.city.districts.map(() => false), nextRolloutAt: Infinity, funded: 0 };
  },
  tick(w, dt) {
    const st = w.cure;
    if (st.research < 1) {
      st.research = Math.min(1, st.research + researchRate(w) * dt);
      if (st.research >= 1) {
        st.nextRolloutAt = w.t;
        w.say('cure', 'good', 'The cure is ready. It is rolling out to the worst-hit districts first.');
      }
      return;
    }
    if (w.t < st.nextRolloutAt) return;
    const waiting = w.city.districts.filter((d) => !st.cured[d.id]);
    if (waiting.length === 0) return;
    const next = waiting.reduce((a, b) => (trueInfection(w, b) > trueInfection(w, a) ? b : a));
    st.cured[next.id] = true;
    st.nextRolloutAt = w.t + CURE.rolloutSeconds;
    w.say('cure', 'good', `The cure has reached ${next.name}`, next);
  },
};

export function fundResearch(w: World): boolean {
  const cost = fundingCost(w);
  const { gain } = CURE.fund;
  if (w.cure.research >= 1) return false;
  if (w.measures.authority < cost) {
    w.say('cure', 'warn', `Funding research needs ${cost} authority`);
    return false;
  }
  w.measures.authority -= cost;
  w.cure.funded++;
  w.cure.research = Math.min(1, w.cure.research + gain);
  return true;
}
