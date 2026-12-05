import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CAMPAIGN } from '../../src/game/features/campaign/config.ts';
import { newSim, run } from '../helpers.ts';

describe('campaign', () => {
  it('is lost when the infection takes too much of the city', () => {
    const sim = newSim();
    const w = sim.world;
    for (const h of w.city.homes) {
      h.infected += h.residents;
      h.residents = 0;
    }
    run(sim, 1.1);
    assert.equal(w.status, 'lost');
    assert.ok(w.campaign.outcome);
  });

  it('is lost when order collapses', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    for (const m of w.measures.byDistrict) m.trust = CAMPAIGN.collapseTrust / 2;
    for (const m of w.measures.byDistrict) m.quarantine = true;
    run(sim, 1.1);
    assert.equal(w.status, 'lost');
  });

  it('left alone, the outbreak takes the city', () => {
    const sim = newSim();
    run(sim, 1800);
    assert.equal(sim.world.status, 'lost');
  });
});
