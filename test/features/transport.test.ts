import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { TRANSPORT } from '../../src/game/features/transport/config.ts';
import { newSim, run } from '../helpers.ts';

describe('transport', () => {
  it('has people walking within their own district, the sick among them', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    for (const h of w.city.homes) {
      const k = Math.floor(h.residents / 2);
      fallSick(w, h, k);
      h.residents -= k;
    }
    run(sim, 30);
    assert.ok(w.transport.walkers.length > 0, 'people are out');
    for (const c of w.transport.walkers) {
      const cell = w.grid.cellAt(c.x, c.y);
      assert.ok(cell < 0 || w.city.districtOf[cell] === c.district || w.city.districts[c.district].neighbours.includes(w.city.districtOf[cell]), 'walkers stay about their district');
    }
    assert.ok(w.transport.walkers.some((c) => c.sick), 'the sick go about too');
  });

  it('opens at 8am with people already out walking and driving, partway along', () => {
    const w = newSim({ quiet: true }).world;
    const walkers = w.transport.walkers.filter((c) => !c.dead);
    const cars = w.transport.vehicles.filter((v) => v.kind === 'car');
    assert.ok(walkers.length > 0 && cars.length > 0, 'the streets are not empty');
    assert.ok(cars.some((v) => v.at > 1), 'caught mid-drive, not all at the kerb');
  });

  it('drives cars between neighbouring districts, and a quarantine stops them', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const cars = new Map<number, { from: number; to: number }>();
    for (let t = 0; t < 300; t++) {
      run(sim, 1);
      for (const v of w.transport.vehicles) if (v.kind === 'car') cars.set(v.id, v);
    }
    assert.ok(cars.size > 0, 'cars are about');
    assert.ok([...cars.values()].every((v) => w.city.districts[v.from].neighbours.includes(v.to)));
    const d = w.city.districts[0];
    w.measures.authority = 1e6;
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    run(sim, MEASURES.sealWithinSeconds + 1);
    assert.ok(w.transport.vehicles.every((v) => v.kind !== 'car' || (v.from !== d.id && v.to !== d.id)), 'nobody drives across it');
  });

  it('runs trains in along the railway to the station and out again, carrying people both ways', () => {
    const sim = newSim({ quiet: true, railway: true });
    const w = sim.world;
    const train = w.transport.lines.find((l) => l.kind === 'train');
    assert.ok(train, 'the station has a railway in');
    assert.ok(train.route[0].x <= 10, 'from the edge of the map');
    run(sim, TRANSPORT.stations.firstAt[1] + 60);
    assert.ok(w.transport.arrivals >= 1);
    assert.ok(w.transport.arrived > 0, 'its passengers got off');
    run(sim, TRANSPORT.stations.dwellSeconds + 1);
    assert.ok(w.transport.departed > 0, 'and others left');
    assert.equal(w.transport.escaped, null, 'nobody carrying it');
  });

  it('loses the city when someone carrying it leaves, unless screening stops them', () => {
    for (const screen of [false, true]) {
      const sim = newSim({ quiet: true, railway: true });
      const w = sim.world;
      const id = w.transport.lines.findIndex((l) => l.kind === 'train');
      const d = w.transport.lines[id].district;
      // Half of everyone in the station's district carries it unseen.
      for (const h of w.city.homes) if (h.district === d) {
        const k = Math.ceil(h.residents / 2);
        h.infected += k;
        h.residents -= k;
      }
      w.measures.authority = 1e6;
      if (screen) {
        assert.ok(sim.apply({ kind: 'station', line: id, mode: 'screen' }));
      }
      for (let t = 0; t < 900 && w.transport.stations[id].departures < 5 && w.status === 'running'; t++) run(sim, 1);
      if (!screen) {
        assert.equal(w.status, 'lost', 'it got out');
        assert.ok(w.campaign.outcome?.includes(w.transport.lines[id].name), w.campaign.outcome ?? '');
      } else assert.ok(w.transport.stations[id].caught > 0, 'screening found some');
    }
  });

  it('warns half a minute before a station nobody has screened first sends a train out', () => {
    const sim = newSim({ quiet: true, railway: true });
    const w = sim.world;
    const id = w.transport.lines.findIndex((l) => l.kind === 'train');
    w.transport.stations[id].nextAt = 100;
    run(sim, 100 + TRANSPORT.stations.dwellSeconds - TRANSPORT.stations.warnSeconds - 5);
    assert.ok(!w.events.entries.some((e) => e.kind === 'station' && e.severity === 'danger'), 'not yet');
    run(sim, 10);
    assert.ok(w.events.entries.some((e) => e.kind === 'station' && e.text.includes('unscreened')));
  });

  it('holds a departure to take the visibly sick off', () => {
    const sim = newSim({ quiet: true, railway: true });
    const w = sim.world;
    const id = w.transport.lines.findIndex((l) => l.kind === 'train');
    const d = w.transport.lines[id].district;
    for (const h of w.city.homes) if (h.district === d) fallSick(w, h, h.residents);
    for (let t = 0; t < 400 && !w.transport.stations[id].boarding?.some((p) => p.ill); t++) run(sim, 0.5);
    const before = w.events.entries.filter((e) => e.kind === 'boarding').length;
    assert.ok(before > 0, 'the sick boarding raised the alarm');
    assert.ok(sim.apply({ kind: 'hold', line: id }));
    assert.ok(!w.transport.stations[id].boarding?.some((p) => p.ill), 'nobody sick left aboard');
  });

  it('runs no services while a station is closed, until trust there runs too low to hold it', () => {
    const sim = newSim({ quiet: true, railway: true });
    const w = sim.world;
    const id = w.transport.lines.findIndex((l) => l.kind === 'train');
    const m = w.measures.byDistrict[w.transport.lines[id].district];
    assert.ok(sim.apply({ kind: 'station', line: id, mode: 'closed' }));
    const trust = m.trust;
    run(sim, TRANSPORT.stations.everySeconds[1] + 10);
    assert.equal(w.transport.stations[id].departures, 0, 'nothing ran');
    assert.ok(m.trust < trust, 'people resent it');
    m.trust = TRANSPORT.stations.ignoreBelow - 0.05;
    run(sim, 200);
    assert.ok(w.transport.stations[id].ignored, 'the closure is ignored');
    assert.ok(w.transport.stations[id].departures > 0, 'services run again');
  });

  it('sends buses in from the edge when there are too few stations', () => {
    const w = newSim({ quiet: true }).world;
    assert.ok(w.transport.lines.length > 0);
    assert.ok(w.transport.lines.every((l) => l.kind === 'bus'));
  });

  it('runs no services at a quarantined stop', () => {
    const sim = newSim({ quiet: true, railway: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    for (const l of w.transport.lines) sim.apply({ kind: 'measure', district: l.district, measure: 'quarantine', on: true });
    w.measures.byDistrict.forEach((m) => (m.trust = 1));
    run(sim, MEASURES.sealWithinSeconds + 1);
    const before = w.transport.arrived;
    run(sim, TRANSPORT.stations.everySeconds[1] + 10);
    assert.equal(w.transport.arrived, before, 'nobody came in once it was sealed');
  });

  it('leaks carloads out of a quarantine nobody trusts', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    w.measures.authority = 1e6;
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    run(sim, MEASURES.sealWithinSeconds + 1);
    w.measures.byDistrict[d.id].trust = 0.1;
    run(sim, TRANSPORT.breakout.everySeconds + 1);
    assert.ok(w.transport.breakouts >= 1);
    assert.ok(w.transport.vehicles.some((v) => v.breakout && v.from === d.id));
    assert.ok(w.events.entries.some((e) => e.kind === 'breakout'));
  });
});
