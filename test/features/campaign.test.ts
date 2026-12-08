import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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


  it('left alone, the outbreak takes the city', () => {
    const sim = newSim();
    run(sim, 1800);
    assert.equal(sim.world.status, 'lost');
  });
});
