import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { peopleIn } from '../../src/game/features/city/queries.ts';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { contactFactor, isSealed } from '../../src/game/features/measures/queries.ts';
import { reported, trueInfection } from '../../src/game/features/infection/queries.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('measures', () => {
  it('cost authority to start and to keep running, and wear trust down', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    const before = w.measures.authority;
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }));
    assert.equal(w.measures.authority, before - MEASURES.standing.curfew.start);
    const trust = w.measures.byDistrict[d.id].trust;
    run(sim, 20);
    assert.ok(w.measures.byDistrict[d.id].trust < trust, 'trust fell');
    assert.ok(contactFactor(w, d) < 1, 'contact is cut');
  });

  it('refuse what cannot be paid for, and lapse when authority runs out', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    w.measures.authority = 0;
    assert.equal(sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true }), false);
    w.measures.authority = 1e6;
    for (const x of w.city.districts) for (const id of ['testing', 'curfew', 'quarantine'] as const) sim.apply({ kind: 'measure', district: x.id, measure: id, on: true });
    w.measures.authority = 0;
    run(sim, 1);
    const running = w.measures.byDistrict.reduce((n, m) => n + Number(m.testing) + Number(m.curfew) + Number(m.quarantine), 0);
    assert.ok(running < w.city.districts.length * 3, 'with nothing left to pay for them, some lapsed');
  });

  it('let a quarantine slip once trust is gone', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    assert.ok(isSealed(w, d));
    w.measures.byDistrict[d.id].trust = MEASURES.unrestBelow / 2;
    assert.ok(!isSealed(w, d));
  });

  it('test: reveal the true infection and isolate cases', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 30;
    const d = w.city.districts[home.district];
    sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true });
    run(sim, 0.1);
    const r = reported(w, d);
    assert.ok(r.share !== null && Math.abs(r.share - trueInfection(w, d)) < 0.05, 'the test result is the true share');
    run(sim, 10);
    assert.ok(w.infection.byDistrict[d.id].found > 0, 'cases were found and isolated');
  });

  it('evacuate the healthy to shelters elsewhere, carrying hidden infection with them unless tested', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts.find((x) => w.city.shelters.every((s) => s.district !== x.id)) ?? w.city.districts[0];
    for (const h of w.city.homes) if (h.district === d.id) h.infected = 1;
    const healthy = peopleIn(w, d).healthy;
    assert.ok(sim.apply({ kind: 'evacuate', district: d.id }));
    assert.ok(peopleIn(w, d).healthy < healthy, 'people left');
    const carried = w.city.shelters.reduce((n, s) => n + s.infected, 0);
    assert.ok(carried > 0, 'untested, the infected went too');
  });

  it('send a response team from the command post', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[2];
    assert.ok(sim.apply({ kind: 'response', district: d.id }));
    assert.equal(w.squads.list.length, 1);
    assert.equal(w.squads.list[0].hunt, d.id);
  });
});
