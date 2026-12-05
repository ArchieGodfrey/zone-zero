import type { Feature } from '../../core/feature.ts';
import { cityPeople } from '../city/queries.ts';
import { VIRUS } from './config.ts';
import type { TraitId } from './types.ts';

const ALL = Object.keys(VIRUS.traits) as TraitId[];

/**
 * The virus changes as it spreads: the more people carry it, the sooner it picks up another trait,
 * each one making some part of the outbreak worse. Keeping numbers down keeps it simple.
 */
export const virus: Feature = {
  name: 'virus',
  init(w) {
    w.virus = { traits: [], points: 0, nextAt: VIRUS.firstAt };
  },
  tick(w, dt) {
    const st = w.virus;
    if (st.traits.length === ALL.length) return;
    const zombies = w.zombies.list.length;
    const ill = cityPeople(w);
    st.points += ((ill.infected + ill.sick) * VIRUS.perInfected + zombies * VIRUS.perZombie) * dt;
    if (st.points < st.nextAt) return;
    st.points -= st.nextAt;
    st.nextAt *= VIRUS.growth;
    const left = ALL.filter((t) => !st.traits.includes(t));
    const trait = w.rng.pick(left);
    st.traits.push(trait);
    const spec = VIRUS.traits[trait];
    w.say('virus', 'danger', `The virus has mutated: ${spec.name}. ${spec.effect}.`);
  },
};
