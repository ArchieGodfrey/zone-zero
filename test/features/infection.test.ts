import assert from 'node:assert/strict';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { describe, it } from 'node:test';
import { peopleIn } from '../../src/game/features/city/queries.ts';
import { reported, trueInfection } from '../../src/game/features/infection/queries.ts';
import { INFECTION } from '../../src/game/features/infection/config.ts';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('infection', () => {
  it('starts with households across the city calling in sick, only one of them with the virus', () => {
    const w = newSim().world;
    const home = w.city.homes.find((h) => h.ill.length > 0);
    assert.ok(home);
    assert.equal(home.ill.length, INFECTION.patientZeroSick);
    assert.equal(home.infected, INFECTION.patientZeroHidden);
    assert.ok(home.ill.every((i) => !i.confirmed), 'nobody knows which is real');
    const d = w.city.districts[home.district];
    assert.equal(reported(w, d).sick, 0);
    assert.equal(reported(w, d).unwell, INFECTION.patientZeroSick, 'the sick are reported unwell');
    const others = w.infection.reported.filter((id) => id !== home.id).map((id) => w.city.homes[id]);
    assert.equal(w.infection.reported.length, Math.min(INFECTION.reportedHomes, w.city.districts.length));
    assert.ok(others.every((h) => h.suspect > 0 && h.ill.length === 0 && h.infected === 0), 'the rest have something else');
    assert.equal(new Set(w.infection.reported.map((id) => w.city.homes[id].district)).size, w.infection.reported.length, 'one a district');
    assert.equal(w.zombies.list.length, 0, 'nobody has turned yet');
    assert.ok(INFECTION.graceSeconds > 0, 'and nobody will for a while');
    assert.ok(w.events.entries.some((e) => e.kind === 'outbreak'));
  });

  it('carries the infected through being sick to turning', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 30;
    run(sim, INFECTION.incubationSeconds / 2);
    assert.ok(home.ill.length > 0, 'some fell sick');
    run(sim, INFECTION.graceSeconds + INFECTION.sickSeconds[1]);
    assert.ok(w.zombies.list.length > 0, 'some turned');
  });

  it('spreads among people living alongside the infected', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 10;
    const d = w.city.districts[home.district];
    const before = peopleIn(w, d).healthy;
    run(sim, 90);
    assert.ok(peopleIn(w, d).healthy < before, 'healthy people were infected');
  });

  it('turns the sick into zombies at their door, biting housemates', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 20);
    run(sim, INFECTION.graceSeconds + INFECTION.sickSeconds[1]);
    assert.ok(w.zombies.list.length > 0, 'some turned');
    assert.ok(w.infection.byDistrict[home.district].turned > 0);
    assert.ok(reported(w, w.city.districts[home.district]).cases > 0, 'turned cases are reported');
  });

  it('turns each sick person at their own time, not before', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    run(sim, INFECTION.graceSeconds);
    fallSick(w, home, 3);
    const first = Math.min(...home.ill.map((i) => i.turnsAt));
    assert.ok(first - w.t >= INFECTION.sickSeconds[0] * 0.5, 'each has a while yet');
    run(sim, first - w.t - 1);
    assert.equal(w.infection.byDistrict[home.district].turned, 0, 'nobody turned early');
    run(sim, 2);
    assert.ok(w.infection.byDistrict[home.district].turned >= 1, 'the first turned on time');
  });

  it('does not cross into a quarantined district', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    for (const h of w.city.homes) if (h.district === d.id) h.infected = h.residents;
    w.measures.authority = 1e6;
    for (const n of d.neighbours) sim.apply({ kind: 'measure', district: n, measure: 'quarantine', on: true });
    // The streets are busy from the start: wait for the quarantines to take hold.
    for (const n of d.neighbours) for (const h of w.city.homes) if (h.district === n) h.infected = 0;
    run(sim, MEASURES.sealWithinSeconds + 1);
    for (const n of d.neighbours) for (const h of w.city.homes) if (h.district === n) {
      h.infected = 0;
      h.ill = [];
    }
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
