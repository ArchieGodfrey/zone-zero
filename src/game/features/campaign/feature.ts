import type { Feature } from '../../core/feature.ts';
import type { World } from '../../core/world.ts';
import { cityPeople } from '../city/queries.ts';
import { averageTrust } from '../measures/queries.ts';
import { CAMPAIGN } from './config.ts';
import { lostShare } from './queries.ts';

/** How a run starts and ends: won when the cure reaches every district, lost to the infection or to collapse. */
export const campaign: Feature = {
  name: 'campaign',
  init(w) {
    w.campaign = { outcome: null, saved: 0 };
  },
  tick(w) {
    if (w.ticks % 20 !== 0) return;
    if (w.cure.cured.every(Boolean)) return end(w, 'won', 'The cure has reached every district. The city is saved.');
    const out = w.transport.escaped;
    if (out) {
      const line = w.transport.lines[out.line];
      const via = line.kind === 'bus' ? 'a bus' : 'a train';
      return end(w, 'lost', `The virus has left the city: ${out.carriers === 1 ? 'someone' : `${out.carriers} people`} carrying it left on ${via} from ${line.name}.`);
    }
    if (lostShare(w) > CAMPAIGN.loseShare) return end(w, 'lost', 'The infection has taken the city.');
    if (averageTrust(w) < CAMPAIGN.collapseTrust) return end(w, 'lost', 'Nobody follows your orders any more. Order has collapsed.');
  },
};

function end(w: World, status: 'won' | 'lost', outcome: string): void {
  w.status = status;
  w.campaign.outcome = outcome;
  w.campaign.saved = cityPeople(w).healthy;
  w.say('outcome', status === 'won' ? 'good' : 'danger', outcome);
}

export function begin(w: World): boolean {
  if (w.status !== 'briefing') return false;
  w.status = 'running';
  w.say('outcome', 'info', 'Reports of people turning violent. The response begins.');
  return true;
}
