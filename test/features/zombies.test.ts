import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('zombies', () => {
  it('go for a nearby occupied home and break in: some bitten, the rest flee to a shelter', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    const people = home.residents;
    const door = home.doors[0];
    for (let i = 0; i < 3; i++) spawnZombie(w, w.grid.centreX(door), w.grid.centreY(door));
    w.squads.list = [];
    run(sim, 120);
    const broken = w.city.homes.filter((h) => h.breached);
    assert.ok(broken.length > 0, 'a home was broken into');
    const sheltered = w.city.shelters.reduce((n, s) => n + s.occupants, 0);
    assert.ok(sheltered > 0, 'some fled to a shelter');
    assert.ok(people > 0);
  });

  it('stay on their side of a quarantined border', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const d = w.city.districts[0];
    w.measures.authority = 1e6;
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    const inside = w.city.homes.filter((h) => h.district === d.id);
    for (const h of inside) h.residents = 0;
    const cell = w.grid.cellAt(inside[0].x, inside[0].y);
    const start = w.grid.nearestOpen(cell, 6);
    const z = spawnZombie(w, w.grid.centreX(start), w.grid.centreY(start));
    run(sim, 30);
    const now = w.grid.cellAt(z.x, z.y);
    assert.equal(w.city.districtOf[now], d.id, 'it never left');
  });
});
