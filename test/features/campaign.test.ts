import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newSim, run } from '../helpers.ts';

describe('campaign', () => {
  it('counts only the turned and dead as lost: the infected can still be saved', () => {
    const sim = newSim();
    const w = sim.world;
    for (const h of w.city.homes) {
      h.infected += h.residents;
      h.residents = 0;
    }
    run(sim, 1.1);
    assert.equal(w.status, 'running', 'everyone infected, nobody lost yet');
  });

  it('is lost when too many of the city have turned or died', () => {
    const sim = newSim();
    const w = sim.world;
    for (const h of w.city.homes) {
      h.infected = 0;
      h.ill = [];
      h.residents = Math.floor(h.residents * 0.5);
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
