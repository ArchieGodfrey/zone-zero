import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { districtIncome, patrolsIn, squadsFor, startCost, testTeams, testTeamsFree } from '../../src/game/features/measures/queries.ts';
import { maxSquads, squadsReady } from '../../src/game/features/squads/queries.ts';
import { isStationShut } from '../../src/game/features/transport/queries.ts';
import { peopleIn } from '../../src/game/features/city/queries.ts';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { barricadeCells, contactFactor, fortifyTrust, isCutOff, isQuarantining, isSealed } from '../../src/game/features/measures/queries.ts';
import { outAndAbout } from '../../src/game/features/transport/queries.ts';
import { reported, trueInfection } from '../../src/game/features/infection/queries.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('standing measures', () => {
  it('cost authority and trust once when ordered, and cut what the district earns while they run', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    run(sim, 0.1);
    const d = w.city.districts[0];
    const m = w.measures.byDistrict[d.id];
    const before = w.measures.funds;
    const cost = startCost(w, d, 'curfew');
    m.trust = 0.2;
    assert.ok(startCost(w, d, 'curfew') > cost, 'dearer where trust is low');
    m.trust = 0.7;
    const earning = districtIncome(w, d);
    assert.ok(earning > 0);
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }));
    assert.equal(w.measures.funds, before - cost, 'paid to start');
    assert.ok(Math.abs(m.trust - (0.7 - MEASURES.standing.curfew.trust)) < 1e-9, 'trust paid once');
    assert.ok(districtIncome(w, d) < earning * 0.6, 'earns about half');
    const trust = m.trust;
    run(sim, 30);
    assert.ok(Math.abs(m.trust - trust) < 1e-6, 'no drain while it runs');
    assert.ok(contactFactor(w, d) < 1);
    sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: false });
    assert.ok(Math.abs(districtIncome(w, d) - earning * (trust / 0.7)) < 1e-6, 'earnings back once lifted');
  });

  it('a curfew takes squads to patrol, lifted when they are called away', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
    const d = w.city.districts[0];
    const ready = squadsReady(w);
    const need = squadsFor(w, d);
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }));
    assert.equal(patrolsIn(w, d).length, need);
    assert.equal(squadsReady(w), ready - need, 'squads taken from the army');
    sim.apply({ kind: 'behaviour', squad: patrolsIn(w, d)[0].id, mode: 'return' });
    run(sim, 0.1);
    assert.equal(w.measures.byDistrict[d.id].curfew, false, 'one called away ends it');
    assert.equal(patrolsIn(w, d).length, 0, 'the rest stand down');
    for (const s of w.squads.list) s.dead = true;
    w.squads.list = [];
    w.squads.lost = maxSquads(w);
    assert.equal(sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }), false, 'no squads, no curfew');
  });

  it('a quarantine closes the station, and earns the district almost nothing', () => {
    const sim = newSim({ quiet: true, railway: true });
    const w = sim.world;
    w.measures.funds = 1e6;
    run(sim, 0.1);
    const id = 0;
    const d = w.city.districts[w.transport.lines[id].district];
    const earning = districtIncome(w, d);
    assert.ok(!isStationShut(w, id));
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true }));
    assert.ok(isStationShut(w, id), 'closed at once');
    assert.ok(districtIncome(w, d) < earning * 0.1);
  });

  it('bring up incidents to answer, settled by default if nobody does', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
    const d = w.city.districts[0];
    const m = w.measures.byDistrict[d.id];
    sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true });
    for (let t = 0; t < 300 && w.measures.incidents.length === 0; t++) run(sim, 1);
    const i = w.measures.incidents[0];
    assert.ok(i, 'something came up');
    assert.ok(w.events.entries.some((e) => e.kind === 'incident' && e.ref === i.id), 'and asks');
    const trust = m.trust;
    assert.ok(sim.apply({ kind: 'incident', id: i.id, answer: 'act' }));
    assert.ok(m.trust < trust, 'breaking it up costs trust');
    assert.equal(w.measures.incidents.length, 0);
    for (let t = 0; t < 300 && w.measures.incidents.length === 0; t++) run(sim, 1);
    const next = w.measures.incidents[0];
    run(sim, MEASURES.incidents.answerSeconds + 1);
    assert.ok(!w.measures.incidents.some((x) => x.id === next.id), 'settled once its time is up');
  });

  it('warn when trust is nearly gone, then panic: people flee unless the district is fortified', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    const m = w.measures.byDistrict[d.id];
    w.measures.funds = 1e6;
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    m.trust = 0.04;
    run(sim, 0.1);
    assert.ok(w.events.entries.some((e) => e.text.startsWith(`Authority in ${d.name} is almost gone`)));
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

  it('cannot test until the first samples identify the virus', () => {
    const sim = newSim({ quiet: true, identified: false });
    const d = sim.world.city.districts[0];
    assert.equal(sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true }), false, 'nothing to test for');
    sim.world.cure.samples = 1;
    run(sim, 0.2);
    assert.ok(sim.world.cure.announced, 'samples identify it');
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true }));
  });

  it('test only as many districts as there are test teams', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
    const teams = testTeams(w);
    const ds = w.city.districts;
    for (let k = 0; k < teams; k++) assert.ok(sim.apply({ kind: 'measure', district: ds[k].id, measure: 'testing', on: true }));
    assert.equal(testTeamsFree(w), 0);
    assert.equal(sim.apply({ kind: 'measure', district: ds[teams].id, measure: 'testing', on: true }), false, 'no team left');
    sim.apply({ kind: 'measure', district: ds[0].id, measure: 'testing', on: false });
    assert.ok(sim.apply({ kind: 'measure', district: ds[teams].id, measure: 'testing', on: true }), 'one freed');
  });

  it('a quarantine slips once trust is gone', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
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
    w.measures.funds = 1e6;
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
    w.measures.funds = 1000;
    assert.equal(sim.apply({ kind: 'evacuate', district: d.id }), false, 'never twice');
  });

  it('stops the standing measures while an evacuation runs, and refuses new ones', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1000;
    const d = w.city.districts.find((x) => w.city.shelters.every((s) => s.district !== x.id)) ?? w.city.districts[0];
    assert.ok(sim.apply({ kind: 'measure', district: d.id, measure: 'testing', on: true }));
    assert.ok(sim.apply({ kind: 'evacuate', district: d.id }));
    assert.equal(w.measures.byDistrict[d.id].testing, false, 'testing stopped');
    assert.equal(sim.apply({ kind: 'measure', district: d.id, measure: 'curfew', on: true }), false, 'nothing new meanwhile');
  });

  it('barricades the district’s open perimeter, and trust falls while people are inside', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1000;
    const d = w.city.districts[0];
    const cells = barricadeCells(w, d);
    assert.ok(cells.length > 0, 'the district has an open perimeter');
    const trust = w.measures.byDistrict[d.id].trust;
    assert.ok(sim.apply({ kind: 'fortify', district: d.id }));
    assert.ok(!isCutOff(w, d), 'it takes time: people can still get out');
    assert.ok(cells.some((i) => w.grid.barricade[i] === 0));
    for (let t = 0; t < 600 && w.measures.byDistrict[d.id].fortifiedAt === null; t++) run(sim, 0.5);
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
    w.measures.funds = 1000;
    const other = w.city.districts[1];
    const before = w.measures.byDistrict[other.id].trust;
    sim.apply({ kind: 'fortify', district: d.id });
    for (let t = 0; t < 600 && w.measures.byDistrict[d.id].fortifiedAt === null; t++) sim.step(0.5);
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
    w.measures.funds = 1000;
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
    w.measures.funds = 1000;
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
    w.measures.funds = 1000;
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
