import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURE } from '../../src/game/features/cure/config.ts';
import { fundingCost } from '../../src/game/features/cure/queries.ts';
import { isCured, labs } from '../../src/game/features/cure/queries.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('cure', () => {
  it('is researched by hospitals in districts under control, and stops when theirs is not', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    assert.equal(labs(w).length, 1);
    run(sim, 10);
    assert.ok(w.cure.research > 0);
    const hospital = w.city.shelters.find((s) => s.kind === 'hospital') as (typeof w.city.shelters)[number];
    for (const h of w.city.homes) if (h.district === hospital.district) h.infected = h.residents;
    assert.equal(labs(w).length, 0, 'out of control: the lab stops');
  });

  it('can be bought faster, each round dearer than the last', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1000;
    const first = fundingCost(w);
    assert.ok(sim.apply({ kind: 'fund' }));
    assert.ok(w.cure.research >= CURE.fund.gain);
    assert.ok(fundingCost(w) > first);
  });

  it('rolls out worst-hit first; there the infected recover and nobody turns', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 10;
    w.cure.research = 0.9999;
    run(sim, 1);
    assert.ok(isCured(w, w.city.districts[home.district]), 'the infected district first');
    run(sim, 5);
    assert.equal(home.infected, 0);
    run(sim, CURE.rolloutSeconds * w.city.districts.length);
    assert.equal(w.status, 'won');
  });
});
