import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import type { Shelter } from '../city/types.ts';
import { trueInfection } from '../infection/queries.ts';
import { spendAuthority } from '../measures/api.ts';
import { virusMod } from '../virus/queries.ts';
import { CURE } from './config.ts';
import { cureMod, fundingCost, isLab, knowsTurning, pendingMilestone, workingLabs } from './queries.ts';
import type { BreakthroughId } from './types.ts';

/**
 * The way out, and it has to be earned: set up labs in hospitals, keep their districts under
 * control, and feed them samples: scientists sent to sick homes, cases testing isolates, the dead put down.
 * Once ready, the cure reaches the worst-hit districts first, one at a time.
 */
export const cure: Feature = {
  name: 'cure',
  init(w) {
    w.cure = { picks: CURE.milestones.map(() => null), research: 0, labs: [], samples: 0, foundSeen: 0, killedSeen: 0, cured: w.city.districts.map(() => false), nextRolloutAt: Infinity, funded: 0, studied: 0, announced: false };
  },
  tick(w, dt) {
    const st = w.cure;
    const found = w.infection.byDistrict.reduce((n, s) => n + s.found, 0);
    st.samples += found - st.foundSeen + (w.zombies.killed - st.killedSeen);
    st.foundSeen = found;
    st.killedSeen = w.zombies.killed;
    if (!st.announced && st.samples > 0) {
      st.announced = true;
      w.say('hospitals', 'good', 'The first samples are in. Hospitals can study them: open a lab at one to start on a cure.');
    }
    if (st.research < 1) {
      const studied = Math.min(st.samples, workingLabs(w).length * CURE.samplesPerSecond * cureMod(w, 'labSpeed') * dt);
      const before = st.research;
      st.samples -= studied;
      const knew = knowsTurning(w);
      st.studied += studied;
      if (!knew && knowsTurning(w)) w.say('cure', 'good', 'The labs can now tell how long each sick person has before they turn. Open a sick home to see.');
      st.research = Math.min(1, st.research + studied * CURE.researchPerSample * virusMod(w, 'research'));
      announceMilestones(w, before);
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
    st.nextRolloutAt = w.t + CURE.rolloutSeconds * cureMod(w, 'rollout');
    w.say('cure', 'good', `The cure has reached ${next.name}`, next);
  },
};

export function openLab(w: World, s: Shelter): boolean {
  if (s.kind !== 'hospital' || s.overrun || isLab(w, s)) return false;
  if (!spendAuthority(w, CURE.openLab.cost, 'A lab')) return false;
  w.cure.labs.push(s.id);
  w.say('cure', 'good', `A lab is open at ${s.name}. Feed it samples: send scientists to sick homes.`, s);
  return true;
}

function announceMilestones(w: World, before: number): void {
  for (const m of CURE.milestones) {
    if (before < m.at && w.cure.research >= m.at) w.say('cure', 'good', `A breakthrough at ${Math.round(m.at * 100)}%: choose where the labs take it next, in the Cure tab.`);
  }
}

/** Takes one of the two breakthroughs on offer at the milestone reached. */
export function pickBreakthrough(w: World, id: BreakthroughId): boolean {
  const k = pendingMilestone(w);
  if (k < 0 || !(CURE.milestones[k].options as BreakthroughId[]).includes(id)) return false;
  w.cure.picks[k] = id;
  w.say('cure', 'good', `${CURE.breakthroughs[id].name}: ${CURE.breakthroughs[id].effect.toLowerCase()}.`);
  return true;
}

export function fundResearch(w: World): boolean {
  if (w.cure.research >= 1) return false;
  if (w.cure.labs.length === 0) {
    w.say('cure', 'warn', 'Open a lab at a hospital first');
    return false;
  }
  if (!spendAuthority(w, fundingCost(w), 'Funding research')) return false;
  w.cure.funded++;
  const before = w.cure.research;
  w.cure.research = Math.min(1, w.cure.research + CURE.fund.gain);
  announceMilestones(w, before);
  return true;
}
