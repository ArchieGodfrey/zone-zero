import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CURE } from '../../src/game/features/cure/config.ts';
import { cureMod, isCured, labCost, knowsTurning, pendingMilestone, workingLabs } from '../../src/game/features/cure/queries.ts';
import { spawnZombie, damageZombie } from '../../src/game/features/zombies/api.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

const hospitalOf = (w: ReturnType<typeof newSim>['world']) => w.city.shelters.find((s) => s.kind === 'hospital') as (typeof w.city.shelters)[number];

describe('cure', () => {
  it('goes nowhere until you open a lab and feed it samples', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    run(sim, 30);
    assert.equal(w.cure.research, 0, 'nobody is working on it');
    w.measures.funds = 1000;
    assert.ok(sim.apply({ kind: 'open-lab', shelter: hospitalOf(w).id }));
    run(sim, 10);
    assert.equal(w.cure.research, 0, 'a lab with no samples does nothing');
    for (let i = 0; i < 10; i++) damageZombie(w, spawnZombie(w, 0, 0), Infinity);
    run(sim, 10);
    assert.ok(w.cure.research > 0, 'the dead put down became samples, and the lab studied them');
  });

  it('stops a lab whose district is out of control', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1000;
    const h = hospitalOf(w);
    sim.apply({ kind: 'open-lab', shelter: h.id });
    assert.equal(workingLabs(w).length, 1);
    for (const home of w.city.homes) if (home.district === h.district) home.infected = home.residents;
    assert.equal(workingLabs(w).length, 0);
  });

  it('opens a lab for funds, each one after for more', () => {
    const sim = newSim({ quiet: true, outskirts: true });
    const w = sim.world;
    assert.equal(labCost(w), CURE.openLab.cost);
    w.measures.funds = CURE.openLab.cost - 1;
    assert.equal(sim.apply({ kind: 'open-lab', shelter: hospitalOf(w).id }), false, 'not enough funds');
    w.measures.funds = CURE.openLab.cost;
    assert.ok(sim.apply({ kind: 'open-lab', shelter: hospitalOf(w).id }));
    assert.equal(labCost(w), CURE.openLab.cost + CURE.openLab.step);
  });

  it('rolls out worst-hit first; there the infected recover, and the run is won', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 10;
    w.cure.research = 1;
    w.cure.nextRolloutAt = w.t;
    run(sim, 1);
    assert.ok(isCured(w, w.city.districts[home.district]), 'the infected district first');
    run(sim, 5);
    assert.equal(home.infected, 0);
    run(sim, CURE.rolloutSeconds * w.city.districts.length);
    assert.equal(w.status, 'won');
  });
});

describe('knowing when the sick turn', () => {
  it('comes once the labs have studied enough samples', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    assert.equal(knowsTurning(w), false);
    w.measures.funds = 1e6;
    const hospital = w.city.shelters.find((s) => s.kind === 'hospital');
    assert.ok(hospital);
    sim.apply({ kind: 'open-lab', shelter: hospital.id });
    w.cure.samples = CURE.knowTurningAfter;
    run(sim, CURE.knowTurningAfter / CURE.samplesPerSecond + 1);
    assert.equal(knowsTurning(w), true);
  });
});

describe('breakthroughs', () => {
  it('are offered at each milestone, one of two picked, and change the game', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    assert.equal(pendingMilestone(w), -1);
    w.cure.research = CURE.milestones[0].at;
    assert.equal(pendingMilestone(w), 0);
    const staff = w.scientists.hired;
    assert.ok(sim.apply({ kind: 'breakthrough', id: 'moreScientists' }), 'the first comes early');
    run(sim, 0.1);
    assert.equal(w.scientists.hired, staff * 2, 'twice the scientists');
    w.cure.research = CURE.milestones[1].at;
    assert.equal(pendingMilestone(w), 1);
    assert.equal(sim.apply({ kind: 'breakthrough', id: 'antivirals' }), false, 'not on offer yet');
    assert.ok(sim.apply({ kind: 'breakthrough', id: 'rapidTests' }));
    assert.equal(pendingMilestone(w), -1);
    assert.equal(cureMod(w, 'visits'), 1.5);
    assert.equal(sim.apply({ kind: 'breakthrough', id: 'contactTracing' }), false, 'the other is gone');
  });
});
