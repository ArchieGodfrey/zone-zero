import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { makeNoise } from '../../src/game/features/noise/api.ts';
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
    // Nobody out on the street to chase instead: this is about the door.
    for (let t = 0; t < 120; t++) {
      w.transport.walkers = [];
      run(sim, 1);
    }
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
    run(sim, MEASURES.sealWithinSeconds + 1);
    const inside = w.city.homes.filter((h) => h.district === d.id);
    for (const h of inside) h.residents = 0;
    const cell = w.grid.cellAt(inside[0].x, inside[0].y);
    const start = w.grid.nearestOpen(cell, 6);
    const z = spawnZombie(w, w.grid.centreX(start), w.grid.centreY(start));
    run(sim, 30);
    const now = w.grid.cellAt(z.x, z.y);
    assert.equal(w.city.districtOf[now], d.id, 'it never left');
  });

  it('are shut in by barricades: a noise outside draws them only to the edge, and nobody inside escapes', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.squads.list = [];
    const d = w.city.districts[0];
    w.measures.authority = 1e6;
    sim.apply({ kind: 'fortify', district: d.id });
    const inside = w.city.homes.filter((h) => h.district === d.id);
    const start = w.grid.nearestOpen(w.grid.cellAt(inside[0].x, inside[0].y), 6);
    const z = spawnZombie(w, w.grid.centreX(start), w.grid.centreY(start));
    for (const h of inside) h.residents = 0;
    const outside = w.city.homes.find((h) => h.district !== d.id && Math.hypot(h.x - z.x, h.y - z.y) < 120) ?? w.city.homes.find((h) => h.district !== d.id)!;
    makeNoise(w, 'siren', outside.x, outside.y);
    w.noise.list[0].radius = 1e4;
    w.noise.list[0].until = 1e9;
    const before = Math.hypot(z.x - outside.x, z.y - outside.y);
    run(sim, 60);
    assert.equal(w.city.districtOf[w.grid.cellAt(z.x, z.y)], d.id, 'it never left');
    assert.ok(Math.hypot(z.x - outside.x, z.y - outside.y) < before, 'it pressed towards the noise');
  });

  it('come to gunfire', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    const door = home.doors[0];
    const z = spawnZombie(w, w.grid.centreX(door), w.grid.centreY(door));
    const at = w.grid.nearestOpen(w.grid.cellAt(home.x + 15, home.y), 6);
    makeNoise(w, 'gunfire', w.grid.centreX(at), w.grid.centreY(at), 99);
    makeNoise(w, 'gunfire', w.grid.centreX(at) + 1, w.grid.centreY(at), 99);
    assert.equal(w.noise.list.length, 1, 'one squad firing is one noise');
    const n = w.noise.list[0];
    const before = Math.hypot(z.x - n.x, z.y - n.y);
    run(sim, 2);
    assert.ok(Math.hypot(z.x - n.x, z.y - n.y) < before);
  });
});

describe('hordes', () => {
  it('follow one another to the same building, and grow at every break-in', () => {
    const sim = newSim({ quiet: true, seed: 2 });
    const w = sim.world;
    w.squads.list = [];
    const home = occupiedHome(w);
    const door = home.doors[0];
    const herd = Array.from({ length: 10 }, () => spawnZombie(w, w.grid.centreX(door) + 8, w.grid.centreY(door) + 2));
    run(sim, 0.2);
    const counts = new Map<unknown, number>();
    for (const z of herd) {
      const place = z.target?.kind === 'home' ? z.target.home : z.target?.shelter;
      counts.set(place, (counts.get(place) ?? 0) + 1);
    }
    assert.ok(Math.max(...counts.values()) >= 6, 'most went for the same building');
    const before = w.zombies.list.filter((z) => !z.dead).length;
    run(sim, 120);
    assert.ok(w.zombies.list.filter((z) => !z.dead).length > before, 'break-ins added to the horde');
  });
});

describe('the dead on the street', () => {
  it('chase people out walking before they go for any door', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = w.city.homes.find((h) => h.residents > 2) as (typeof w.city.homes)[number];
    const door = w.grid.nearestOpen(home.doors[0], 10);
    const x = w.grid.centreX(door);
    const y = w.grid.centreY(door);
    // Standing at their door for a while: a path that never leaves it.
    w.transport.walkers.push({ id: w.newId(), x, y, dead: false, district: home.district, home: home.id, path: Array(400).fill(door), pathAt: 0, heading: 0, sick: false });
    const z = spawnZombie(w, x, y + 3);
    const before = home.residents;
    for (let t = 0; t < 200 && w.transport.walkers.some((c) => !c.dead && c.home === home.id); t++) sim.step(0.05);
    assert.ok(home.residents < before, 'the walker was caught: one fewer healthy at home');
    assert.ok(!z.dead);
  });
});
