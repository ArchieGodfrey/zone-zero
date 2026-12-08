import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { awaitingAction, scientistsReady } from '../../src/game/features/scientists/queries.ts';
import { SCIENTISTS } from '../../src/game/features/scientists/config.ts';
import { TRANSPORT } from '../../src/game/features/transport/config.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('scientists', () => {
  it('drive to a sick home, take samples and bring them back for the labs', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 2);
    home.ill.forEach((i) => (i.turnsAt = Infinity));
    assert.ok(sim.apply({ kind: 'scientist', home: home.id }));
    assert.equal(w.scientists.list.length, 1);
    const before = w.cure.samples;
    for (let t = 0; t < 600 && w.scientists.list.length > 0; t++) run(sim, 1);
    assert.equal(w.scientists.list.length, 0, 'back home');
    assert.equal(w.scientists.testing.length, 1, 'the hospital tests them');
    assert.ok(home.ill.every((i) => !i.confirmed), 'not confirmed until the result');
    run(sim, SCIENTISTS.testSeconds + 1);
    assert.ok(home.ill.every((i) => i.confirmed), 'positive: confirmed');
    assert.ok(w.scientists.delivered > 0);
    assert.ok(w.cure.samples > before, 'the labs have more samples');
  });

  it('sample a home once: it cannot be sent another and stops asking for one', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 2);
    home.ill.forEach((i) => (i.turnsAt = Infinity));
    assert.ok(awaitingAction(w, home));
    sim.apply({ kind: 'scientist', home: home.id });
    for (let t = 0; t < 600 && w.scientists.list.length > 0; t++) run(sim, 1);
    assert.equal(w.scientists.list.length, 0, 'back home');
    assert.ok(!awaitingAction(w, home), 'no bubble while the samples are tested');
    assert.ok(!sim.apply({ kind: 'scientist', home: home.id }), 'no second scientist');
    assert.equal(w.scientists.list.length, 0);
    run(sim, SCIENTISTS.testSeconds + 1);
    assert.ok(awaitingAction(w, home), 'confirmed: now it wants a quarantine team');
    assert.ok(!sim.apply({ kind: 'scientist', home: home.id }), 'and no scientist');
  });

  it('find the households unwell with something else: all clear, nothing to do', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.suspect = 2;
    assert.ok(awaitingAction(w, home), 'they look the same as the sick');
    sim.apply({ kind: 'scientist', home: home.id });
    for (let t = 0; t < 600 && (w.scientists.list.length > 0 || w.scientists.testing.length > 0); t++) run(sim, 1);
    assert.equal(home.suspect, 0, 'all clear');
    assert.ok(!awaitingAction(w, home));
    assert.equal(w.scientists.delivered, 0, 'nothing for the labs');
  });

  it('always drive, twice as fast as other cars, even next door', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    assert.equal(SCIENTISTS.driveSpeed, 2 * TRANSPORT.drive.speed);
    const home = occupiedHome(w);
    fallSick(w, home, 1);
    const hospital = w.city.shelters.find((s) => s.kind === 'hospital')!;
    const door = { x: w.grid.centreX(hospital.doors[0]), y: w.grid.centreY(hospital.doors[0]) };
    const next = w.city.homes.find((h) => h.residents > 0 && Math.hypot(h.x - door.x, h.y - door.y) < 60);
    for (const h of next ? [home, next] : [home]) {
      fallSick(w, h, 1);
      sim.apply({ kind: 'scientist', home: h.id });
    }
    for (const s of w.scientists.list) assert.ok(s.route && s.route.length > 1, 'in the ambulance');
  });

  it('are safe in the ambulance; a break-in hurts them and they flee, a second before they heal kills them', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 1);
    home.ill.forEach((i) => (i.turnsAt = Infinity));
    sim.apply({ kind: 'scientist', home: home.id });
    const s = w.scientists.list[0];
    const z = spawnZombie(w, s.x, s.y);
    z.hp = Infinity;
    run(sim, 1);
    assert.equal(w.scientists.list.length, 1, 'driving: the dead cannot get at them');
    for (let t = 0; t < 600 && s.phase !== 'sampling'; t++) run(sim, 0.1);
    assert.equal(s.phase, 'sampling');
    home.breached = true;
    run(sim, 0.1);
    assert.equal(w.scientists.lost, 0, 'hurt, not killed');
    assert.ok(s.hp < SCIENTISTS.hp && (s.phase as string) === 'back', 'and on the way back');
    s.stop = 0;
    s.phase = 'sampling';
    run(sim, 0.1);
    assert.equal(w.scientists.lost, 1, 'caught again before healing');
  });

  it('rest at the hospital when they come back hurt, then go out again', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 1);
    home.ill.forEach((i) => (i.turnsAt = Infinity));
    const ready = scientistsReady(w);
    sim.apply({ kind: 'scientist', home: home.id });
    const s = w.scientists.list[0];
    s.hp = 4;
    for (let t = 0; t < 900 && !s.dead; t++) run(sim, 0.2);
    assert.equal(w.scientists.recovering.length, 1, 'resting');
    assert.equal(scientistsReady(w), ready - 1);
    run(sim, (SCIENTISTS.hp - 4) * SCIENTISTS.healSecondsPerHp + 1);
    assert.equal(scientistsReady(w), ready, 'well again');
  });

  it('are few, one for every two districts, each out of hand until they are back', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const staff = Math.max(1, Math.floor(w.city.districts.length / SCIENTISTS.districtsPerScientist));
    assert.equal(scientistsReady(w), staff);
    const homes = w.city.homes.filter((h) => h.residents > 0).slice(0, staff + 1);
    for (const h of homes) {
      fallSick(w, h, 1);
      h.ill.forEach((i) => (i.turnsAt = Infinity));
    }
    const authority = w.measures.funds;
    for (const h of homes.slice(0, staff)) assert.ok(sim.apply({ kind: 'scientist', home: h.id }));
    assert.equal(w.measures.funds, authority, 'sending one costs no authority');
    assert.equal(scientistsReady(w), 0);
    assert.equal(sim.apply({ kind: 'scientist', home: homes[staff].id }), false, 'nobody left to send');
    for (let t = 0; t < 600 && w.scientists.list.length > 0; t++) run(sim, 1);
    assert.equal(scientistsReady(w), staff, 'all back');
  });

  it('come out of a break-in alive with an escort, who shoots the dead near them', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.squads.unlocked.push('escorts');
    const home = occupiedHome(w);
    fallSick(w, home, 1);
    home.ill.forEach((i) => (i.turnsAt = Infinity));
    sim.apply({ kind: 'scientist', home: home.id });
    const s = w.scientists.list[0];
    for (let t = 0; t < 600 && s.phase !== 'sampling'; t++) run(sim, 0.1);
    const z = spawnZombie(w, s.x + 5, s.y);
    home.breached = true;
    run(sim, 3);
    assert.equal(w.scientists.lost, 0, 'got out');
    assert.equal(s.phase, 'back');
    assert.ok(z.dead, 'the escort shot it');
  });

  it('can call at more homes on one trip: more samples, back later', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const homes = w.city.homes.filter((h) => h.residents > 2 && h.district === occupiedHome(w).district).slice(0, 2);
    for (const h of homes) {
      fallSick(w, h, 2);
      h.ill.forEach((i) => (i.turnsAt = Infinity));
    }
    sim.apply({ kind: 'scientist', home: homes[0].id });
    const s = w.scientists.list[0];
    assert.ok(sim.apply({ kind: 'scientist-stop', scientist: s.id, home: homes[1].id }));
    assert.deepEqual(s.stops, [homes[0].id, homes[1].id]);
    for (let t = 0; t < 900 && w.scientists.list.length > 0; t++) run(sim, 1);
    const [a, b] = w.scientists.testing;
    assert.equal(b.from, a.until, 'one home tested at a time');
    run(sim, 2 * SCIENTISTS.testSeconds + 1);
    assert.equal(w.scientists.delivered, 2 * 2 * 2, 'samples from both homes');
  });
});
