import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { peopleIn } from '../../src/game/features/city/queries.ts';
import { reported, trueInfection } from '../../src/game/features/infection/queries.ts';
import { INFECTION } from '../../src/game/features/infection/config.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('infection', () => {
  it('starts with a few hidden cases in one home, and one reported case out on the street', () => {
    const w = newSim().world;
    const cases = w.city.homes.filter((h) => h.infected > 0);
    assert.equal(cases.length, 1);
    assert.equal(cases[0].infected, INFECTION.patientZero);
    const d = w.city.districts[w.infection.origin.district];
    assert.equal(reported(w, d).cases, 1, 'the first to turn is reported');
    assert.equal(w.zombies.list.length, 1);
    assert.equal(reported(w, d).share, null, 'nobody has tested yet');
    assert.ok(w.events.entries.some((e) => e.kind === 'outbreak'));
  });

  it('spreads among people living alongside the infected', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 10;
    const d = w.city.districts[home.district];
    const before = peopleIn(w, d).healthy;
    run(sim, 30);
    assert.ok(peopleIn(w, d).healthy < before, 'healthy people were infected');
  });

  it('turns the infected into zombies at their door, biting housemates', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 20;
    run(sim, INFECTION.incubationSeconds / 2);
    assert.ok(w.zombies.list.length > 0, 'some turned');
    assert.ok(w.infection.byDistrict[home.district].turned > 0);
    assert.ok(reported(w, w.city.districts[home.district]).cases > 0, 'turned cases are reported');
  });

  it('does not cross into a quarantined district', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    for (const h of w.city.homes) if (h.district === d.id) h.infected = h.residents;
    w.measures.authority = 1e6;
    for (const n of d.neighbours) sim.apply({ kind: 'measure', district: n, measure: 'quarantine', on: true });
    for (const h of w.city.homes) if (h.district === d.id) h.infected = h.residents;
    w.zombies.list = [];
    // No zombies, no turning yet: only contact could carry it.
    for (let t = 0; t < 20; t += 0.05) {
      sim.step(0.05);
      w.zombies.list = [];
    }
    for (const n of d.neighbours) assert.equal(trueInfection(w, w.city.districts[n]), 0, `${w.city.districts[n].name} stayed clean`);
  });
});
