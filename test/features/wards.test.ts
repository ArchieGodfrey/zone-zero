import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { INFECTION } from '../../src/game/features/infection/config.ts';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { awaitingAction } from '../../src/game/features/scientists/queries.ts';
import { WARDS } from '../../src/game/features/wards/config.ts';
import { canQuarantine, outbreakRisk, wardTeamFor } from '../../src/game/features/wards/queries.ts';
import { isKnownCase } from '../../src/game/features/city/queries.ts';
import { CURE } from '../../src/game/features/cure/config.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

const confirmedHome = (sim: ReturnType<typeof newSim>, n = 2) => {
  const w = sim.world;
  const home = occupiedHome(w);
  fallSick(w, home, n, true);
  home.ill.forEach((i) => (i.turnsAt = Infinity));
  return home;
};

describe('quarantine teams', () => {
  it('take a home’s confirmed sick to a hospital and hold them there, for a little trust', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = confirmedHome(sim);
    const m = w.measures.byDistrict[home.district];
    assert.ok(awaitingAction(w, home), 'it asks for a team');
    assert.ok(sim.apply({ kind: 'quarantine-home', home: home.id }));
    assert.ok(!awaitingAction(w, home), 'not once one is sent');
    assert.ok(!sim.apply({ kind: 'quarantine-home', home: home.id }), 'one team at a time');
    let lost = 0;
    for (let t = 0; t < 6000 && home.ill.length > 0; t++) {
      const before = m.trust;
      run(sim, 0.1);
      lost = before - m.trust;
    }
    assert.ok(lost > 0 && lost < MEASURES.terminate.trust / 2, 'a little trust, far less than terminating');
    for (let t = 0; t < 600 && w.wards.admitted === 0; t++) run(sim, 1);
    assert.equal(w.wards.admitted, 2);
    assert.equal(home.ill.length, 0, 'out of the home');
    const held = Object.values(w.wards.held).reduce((a, b) => a + b, 0);
    assert.equal(held, 2, 'held at a hospital');
  });

  it('take the whole household, catching anyone carrying it unseen', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = confirmedHome(sim, 1);
    home.infected = 2;
    const well = home.residents;
    assert.ok(well > 0);
    sim.apply({ kind: 'quarantine-home', home: home.id });
    for (let t = 0; t < 600 && w.wards.admitted === 0 && w.wards.teamsLost === 0; t++) run(sim, 1);
    assert.equal(home.residents + home.infected + home.ill.length, 0, 'nobody left at home');
    assert.equal(w.wards.admitted, 3, 'the sick and the carriers are held');
    assert.ok(w.events.entries.some((e) => e.text.startsWith('Caught early')));
  });

  it('cannot take the unwell nobody has confirmed', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 2);
    assert.ok(!sim.apply({ kind: 'quarantine-home', home: home.id }));
  });

  it('turn with a patient whose time runs out on the way', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    run(sim, INFECTION.graceSeconds);
    const home = confirmedHome(sim, 1);
    sim.apply({ kind: 'quarantine-home', home: home.id });
    const team = w.squads.list[w.squads.list.length - 1];
    for (let t = 0; t < 600 && team.patients.length === 0; t++) run(sim, 0.5);
    assert.equal(team.patients.length, 1, 'picked up');
    team.patients[0].turnsAt = w.t;
    const aboard = 1 + team.carriers + team.household + WARDS.crew;
    const before = w.zombies.list.length;
    run(sim, 0.1);
    assert.ok(team.dead, 'the team is lost');
    assert.equal(w.zombies.list.length - before, aboard, 'everyone aboard turns');
    assert.equal(w.wards.teamsLost, 1);
  });

  it('make an outbreak at the hospital likelier the more they hold', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const hospital = w.city.shelters.find((s) => s.kind === 'hospital')!;
    w.wards.held[hospital.id] = 1;
    const one = outbreakRisk(w, hospital);
    w.wards.held[hospital.id] = 10;
    assert.ok(outbreakRisk(w, hospital) > one * 5, 'grows with the patients held');
    w.wards.held[hospital.id] = 400;
    run(sim, 30);
    assert.equal(w.wards.held[hospital.id], 0, 'they broke out');
    assert.ok(w.zombies.list.length >= 400);
    assert.ok(w.events.entries.some((e) => e.text.startsWith('An outbreak at')));
  });
});

describe('automation', () => {
  it('testing traces a positive case’s household: a known case waiting for a team', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    const h = occupiedHome(w);
    h.infected = 20;
    sim.apply({ kind: 'measure', district: h.district, measure: 'testing', on: true });
    for (let t = 0; t < 120 && !h.traced; t++) run(sim, 1);
    assert.ok(h.traced, 'traced from a positive test');
    assert.ok(isKnownCase(h) && canQuarantine(h));
    assert.ok(sim.apply({ kind: 'quarantine-home', home: h.id }), 'a team can take the household');
  });

  it('standing orders send a team to known households without being asked', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    const h = occupiedHome(w);
    h.traced = true;
    run(sim, 2);
    assert.equal(wardTeamFor(w, h), undefined, 'nothing happens before the unlock');
    assert.ok(sim.apply({ kind: 'unlock', id: 'orders' }));
    run(sim, 2);
    assert.ok(wardTeamFor(w, h), 'a team is on its way');
  });

  it('field protocol sends free scientists to new reports by themselves, once research is far enough on', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const h = occupiedHome(w);
    fallSick(w, h, 1);
    run(sim, 2);
    assert.equal(w.scientists.list.length, 0, 'not before Field protocol');
    w.cure.research = CURE.fieldProtocolAt;
    run(sim, 2);
    assert.ok(w.scientists.list.some((s) => s.stops.includes(h.id)), 'a scientist went by themselves');
  });

  it('zoning orders a measure in every district with known cases at once', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    const homes = w.city.districts.slice(0, 2).map((d) => occupiedHome(w, d.id));
    for (const h of homes) fallSick(w, h, 1);
    assert.equal(sim.apply({ kind: 'measure-all', measure: 'testing', on: true }), false, 'locked at first');
    assert.ok(sim.apply({ kind: 'unlock', id: 'armour' }));
    assert.ok(sim.apply({ kind: 'unlock', id: 'zoning' }));
    assert.ok(sim.apply({ kind: 'measure-all', measure: 'testing', on: true }));
    for (const h of homes) assert.ok(w.measures.byDistrict[h.district].testing);
    assert.ok(sim.apply({ kind: 'measure-all', measure: 'testing', on: false }));
    assert.ok(w.measures.byDistrict.every((m) => !m.testing));
  });
});
