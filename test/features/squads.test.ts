import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createSquad } from '../../src/game/features/squads/api.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { newSim, run } from '../helpers.ts';

describe('squads', () => {
  it('shoot the dead in range', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const s = createSquad(w, w.city.hq);
    const z = spawnZombie(w, s.x + 12, s.y);
    z.speed = 0;
    run(sim, 5);
    assert.ok(z.dead);
    assert.equal(w.zombies.killed, 1);
  });

  it('walk where they are sent', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const s = createSquad(w, w.city.hq);
    const to = { x: w.city.hq.x + 90, y: w.city.hq.y };
    assert.ok(sim.apply({ kind: 'move', squads: [s.id], to }));
    run(sim, 60);
    assert.ok(Math.hypot(s.x - to.x, s.y - to.y) < 6);
  });

  it('as a response team, hunt the dead across their district', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1000;
    const d = w.city.districts.reduce((a, b) => (Math.hypot(b.x - w.city.hq.x, b.y - w.city.hq.y) > Math.hypot(a.x - w.city.hq.x, a.y - w.city.hq.y) ? b : a));
    const home = w.city.homes.find((h) => h.district === d.id) as (typeof w.city.homes)[number];
    const z = spawnZombie(w, w.grid.centreX(home.doors[0]), w.grid.centreY(home.doors[0]));
    z.speed = 0;
    assert.ok(sim.apply({ kind: 'team', district: d.id, team: 'car' }));
    run(sim, 300);
    assert.ok(z.dead, 'the team found it');
  });
});
