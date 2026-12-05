import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { reported } from '../../src/game/features/infection/queries.ts';
import { borderFactor, isTestCentre } from '../../src/game/features/testing/queries.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('testing', () => {
  it('opens a test centre and booths on the roads out', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true });
    run(sim, 0.1);
    const t = w.testing.byDistrict[d.id];
    assert.ok(t.centre, 'a centre opened');
    assert.ok(isTestCentre(w, t.centre.kind, t.centre.id));
    assert.ok(t.booths.length > 0, 'booths went up');
    const nb = w.city.districts[d.neighbours[0]];
    assert.ok(borderFactor(w, d, nb) < 1, 'booths cut the spread over the border');
  });

  it('isolates the unwell and the hidden cases who test positive', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 3);
    home.ill.forEach((i) => (i.turnsAt = Infinity));
    home.infected = 3;
    const d = w.city.districts[home.district];
    assert.equal(reported(w, d).sick, 0, 'nobody is confirmed yet');
    assert.equal(reported(w, d).unwell, 3);
    w.measures.authority = 1e6;
    sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true });
    run(sim, 150);
    assert.ok(w.testing.tested > 0, 'people came to the centre');
    assert.ok(home.ill.length < 3, 'some of the unwell were isolated');
    assert.ok(home.infected < 3, 'some hidden cases were isolated');
    assert.ok(w.infection.byDistrict[d.id].found > 0, 'hidden cases were found');
    assert.ok(w.events.entries.some((e) => e.kind === 'test'), 'and reported');
  });
});
