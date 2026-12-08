import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { startCost, testTeams, testTeamsFree, trustDrain } from '../../src/game/features/measures/queries.ts';
import { peopleIn } from '../../src/game/features/city/queries.ts';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { barricadeCells, contactFactor, fortifyTrust, isCutOff, isQuarantining, isSealed } from '../../src/game/features/measures/queries.ts';
import { outAndAbout } from '../../src/game/features/transport/queries.ts';
import { reported, trueInfection } from '../../src/game/features/infection/queries.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('standing measures', () => {
  it('lift themselves once trust falls below the level set', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true });
    sim.apply({ kind: 'auto-lift', district: d.id, measure: 'curfew', below: 0.6 });
    w.measures.byDistrict[d.id].trust = 0.61;
    run(sim, 10);
    assert.equal(w.measures.byDistrict[d.id].curfew, false);
  });

  it('cost authority to keep running; a curfew cuts contact and wears trust down', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    const before = w.measures.authority;
    const cost = startCost(w, d, 'curfew');
    w.measures.byDistrict[d.id].trust = 0.2;
    assert.ok(startCost(w, d, 'curfew') > cost, 'dearer where trust is low');
    w.measures.byDistrict[d.id].trust = 0.7;
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }));
    assert.equal(w.measures.authority, before - cost, 'paid to start');
    const trust = w.measures.byDistrict[d.id].trust;
    run(sim, 20);
    assert.ok(w.measures.byDistrict[d.id].trust < trust, 'trust fell');
    assert.ok(contactFactor(w, d) < 1);
  });

  it('warn when trust is nearly gone, then panic: people flee unless the district is fortified', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    const m = w.measures.byDistrict[d.id];
    w.measures.authority = 1e6;
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    m.trust = 0.04;
    run(sim, 0.1);
    assert.ok(w.events.entries.some((e) => e.text.startsWith(`Trust in ${d.name} is almost gone`)));
    const people = () => peopleIn(w, d).healthy + peopleIn(w, d).infected + peopleIn(w, d).sick;
    const before = people();
    m.trust = 0;
    for (let t = 0; t < 30; t++) {
      m.trust = 0;
      run(sim, 1);
    }
    assert.ok(m.panicking, 'panic');
    assert.ok(w.transport.fled > 0 && people() < before, 'people fled, past the quarantine');
  });

  it('test only as many districts as there are test teams', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    const teams = testTeams(w);
    const ds = w.city.districts;
    for (let k = 0; k < teams; k++) assert.ok(sim.apply({ kind: 'measure', district: ds[k].id, measure: 'testing', on: true }));
    assert.equal(testTeamsFree(w), 0);
    assert.equal(sim.apply({ kind: 'measure', district: ds[teams].id, measure: 'testing', on: true }), false, 'no team left');
    sim.apply({ kind: 'measure', district: ds[0].id, measure: 'testing', on: false });
    assert.ok(sim.apply({ kind: 'measure', district: ds[teams].id, measure: 'testing', on: true }), 'one freed');
  });

  it('wear trust down faster the longer a curfew runs', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    w.measures.authority = 1e6;
    sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true });
    const fresh = trustDrain(w, d);
    run(sim, MEASURES.fatigueSeconds);
    assert.ok(trustDrain(w, d) > fresh * 1.8, 'about twice as fast after a while');
    sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: false });
    sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true });
    assert.ok(Math.abs(trustDrain(w, d) - fresh) < 1e-9, 'fresh again once lifted and restarted');
  });

  it('lapse when authority runs out', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    for (const x of w.city.districts) for (const id of ['testing', 'curfew', 'quarantine'] as const) sim.apply({ kind: 'measure', district: x.id, measure: id, on: true });
    w.measures.authority = 0;
    run(sim, 1);
    const running = w.measures.byDistrict.reduce((n, m) => n + Number(m.testing) + Number(m.curfew) + Number(m.quarantine), 0);
    assert.ok(running < w.city.districts.length * 3);
  });

  it('a quarantine slips once trust is gone', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    run(sim, MEASURES.sealWithinSeconds + 1);
    assert.ok(isSealed(w, d));
    w.measures.byDistrict[d.id].trust = MEASURES.unrestBelow / 2;
    assert.ok(!isSealed(w, d));
  });

  it('a quarantine sends everyone home first, and holds once they are in', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    run(sim, 30);
    const d = w.city.districts.find((x) => outAndAbout(w, x) > 0) ?? w.city.districts[0];
    const out = new Set(w.transport.walkers.map((c) => c.id));
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    assert.ok(isQuarantining(w, d), 'quarantining while people are out');
    assert.ok(!isSealed(w, d), 'the border is not closed yet');
    run(sim, MEASURES.sealWithinSeconds + 1);
    assert.ok(isSealed(w, d), 'sealed once they are home or the wait runs out');
    assert.ok(w.transport.walkers.filter((c) => c.district === d.id).every((c) => out.has(c.id)), 'nobody new goes out');
  });

  it('testing gives a running estimate of the true infection', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    home.infected = 20;
    const d = w.city.districts[home.district];
    sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true });
    run(sim, 0.1);
    const r = reported(w, d);
    assert.ok(r.share !== null && Math.abs(r.share - trueInfection(w, d)) < 0.05);
  });

  it('a quarantine takes over testing and curfew: it tests door to door and cuts contact, and they cannot be ordered alongside it', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    const home = occupiedHome(w);
    home.infected = 20;
    const d = w.city.districts[home.district];
    const m = w.measures.byDistrict[d.id];
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true }));
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }));
    const free = testTeamsFree(w);
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true }));
    assert.ok(!m.testing && !m.curfew, 'testing and curfew give way to the quarantine');
    assert.equal(testTeamsFree(w), free + 1, 'its test team is freed');
    assert.ok(!sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true }), 'testing cannot be ordered under it');
    assert.ok(!sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }), 'nor a curfew');
    m.trust = 1;
    assert.ok(contactFactor(w, d) < 1, 'contact is cut');
    const tested = w.testing.tested;
    run(sim, 30);
    assert.ok(w.testing.tested > tested, 'people are tested');
    assert.equal(w.testing.visitors.length, 0, 'at home: nobody walks to the test centre');
    assert.notEqual(reported(w, d).share, null, 'the infection is measured');
  });
});

describe('acting now', () => {
  it('evacuates over time: the healthy and hidden infection go to shelters elsewhere, the sick stay', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts.find((x) => w.city.shelters.every((s) => s.district !== x.id)) ?? w.city.districts[0];
    for (const h of w.city.homes) if (h.district === d.id) {
      h.infected = 1;
      fallSick(w, h, Math.min(1, h.residents));
      h.residents -= Math.min(1, h.residents);
    }
    const before = peopleIn(w, d);
    assert.ok(sim.apply({ kind: 'evacuate', district: d.id }));
    assert.equal(peopleIn(w, d).healthy, before.healthy, 'nobody has gone yet: it takes time');
    run(sim, 6);
    const after = peopleIn(w, d);
    assert.ok(after.healthy < before.healthy, 'people are going');
    assert.ok(w.city.shelters.filter((s) => s.district !== d.id).every((s) => s.ill.length === 0), 'the sick stayed');
    assert.ok(w.city.shelters.reduce((n, s) => n + s.infected, 0) > 0, 'hidden infection went with them');
    run(sim, 120);
    assert.equal(w.measures.byDistrict[d.id].evacuatingAt, null, 'the order finishes');
  });

  it('barricades the district’s open perimeter, and trust falls while people are inside', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1000;
    const d = w.city.districts[0];
    const cells = barricadeCells(w, d);
    assert.ok(cells.length > 0, 'the district has an open perimeter');
    const trust = w.measures.byDistrict[d.id].trust;
    assert.ok(sim.apply({ kind: 'fortify', district: d.id }));
    assert.ok(cells.every((i) => w.grid.barricade[i] === 1), 'the perimeter is barricaded');
    assert.ok(w.measures.byDistrict[d.id].trust < trust, 'trust fell: people were inside');
    assert.ok(isCutOff(w, d), 'nothing crosses its border now');
    assert.equal(sim.apply({ kind: 'fortify', district: d.id }), false, 'already barricaded');
    const empty = w.city.districts[1];
    for (const h of w.city.homes) if (h.district === empty.id) {
      h.residents = 0;
      h.infected = 0;
      h.ill = [];
    }
    for (const s of w.city.shelters) if (s.district === empty.id) {
      s.occupants = 0;
      s.infected = 0;
      s.ill = [];
    }
    w.transport.walkers = w.transport.walkers.filter((c) => c.district !== empty.id);
    const plain = w.measures.byDistrict[empty.id].trust;
    assert.ok(sim.apply({ kind: 'fortify', district: empty.id }));
    assert.equal(w.measures.byDistrict[empty.id].trust, plain, 'nobody inside: no trust lost');
  });

  it('costs more trust the more people it shuts in, and some everywhere else', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    const full = fortifyTrust(w, d);
    for (const h of w.city.homes) if (h.district === d.id) h.residents = Math.floor(h.residents / 4);
    const fewer = fortifyTrust(w, d);
    assert.ok(full.trapped > fewer.trapped);
    assert.ok(full.here > fewer.here, 'more trapped, more trust lost');
    assert.ok(full.here <= MEASURES.fortifyTrust.max);
    w.measures.authority = 1000;
    const other = w.city.districts[1];
    const before = w.measures.byDistrict[other.id].trust;
    sim.apply({ kind: 'fortify', district: d.id });
    assert.ok(w.measures.byDistrict[other.id].trust < before, 'word gets round');
  });

  it('sounds a siren on the nearest road, which the dead go to', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.squads.list = [];
    const home = occupiedHome(w);
    const door = home.doors[0];
    const z = spawnZombie(w, w.grid.centreX(door), w.grid.centreY(door));
    const at = { x: home.x + 60, y: home.y };
    w.measures.authority = 1000;
    assert.ok(sim.apply({ kind: 'siren', at }));
    const n = w.noise.list[0];
    assert.ok(n && n.kind === 'siren');
    const before = Math.hypot(z.x - n.x, z.y - n.y);
    run(sim, 20);
    assert.ok(Math.hypot(z.x - n.x, z.y - n.y) < before - 10, 'it walked towards the siren');
    run(sim, 40);
    assert.equal(w.noise.list.length, 0, 'the siren dies away');
  });

  it('strikes the biggest horde in a district after a warning, killing everything in the blast', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1000;
    w.squads.unlocked.push('strike');
    w.squads.list = [];
    const home = occupiedHome(w);
    const d = w.city.districts[home.district];
    const horde = Array.from({ length: 6 }, () => spawnZombie(w, home.x, home.y));
    for (const z of horde) z.speed = 0;
    assert.equal(sim.apply({ kind: 'strike', district: (d.id + 1) % w.city.districts.length }), false, 'no horde there');
    assert.ok(sim.apply({ kind: 'strike', district: d.id }));
    run(sim, MEASURES.strike.delay + 0.5);
    assert.ok(horde.every((z) => z.dead));
    assert.ok(w.measures.struck > 0, 'people died with them');
  });

  it('sends response teams that pay for speed: a helicopter is there long before a team on foot', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1000;
    w.squads.unlocked.push('heli');
    const d = w.city.districts.reduce((a, b) => (Math.hypot(b.x - w.city.hq.x, b.y - w.city.hq.y) > Math.hypot(a.x - w.city.hq.x, a.y - w.city.hq.y) ? b : a));
    assert.ok(sim.apply({ kind: 'team', district: d.id, team: 'foot' }));
    assert.ok(sim.apply({ kind: 'team', district: d.id, team: 'heli' }));
    const [foot, heli] = w.squads.list;
    run(sim, 15);
    assert.ok(!heli.transit, 'the helicopter has landed');
    assert.ok(foot.transit, 'the team on foot is still walking');
  });
});

describe('terminating a sick home', () => {
  it('sends a squad that kills everyone inside, and trust falls hard', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 2);
    const trust = w.measures.byDistrict[home.district].trust;
    assert.ok(sim.apply({ kind: 'terminate', home: home.id }));
    for (let t = 0; t < 300 && w.squads.list.some((s) => s.clear === home.id); t++) run(sim, 1);
    assert.equal(home.residents + home.infected + home.ill.length, 0, 'nobody is left');
    assert.ok(w.measures.byDistrict[home.district].trust <= trust - MEASURES.terminate.trust + 0.05, 'trust fell');
  });
});
