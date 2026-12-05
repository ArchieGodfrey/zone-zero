import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('scientists', () => {
  it('walk to a sick home, take samples and bring them back for the labs', () => {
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
    assert.ok(w.scientists.delivered > 0);
    assert.ok(w.cure.samples > before, 'the labs have more samples');
  });

  it('can be caught by the dead', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    fallSick(w, home, 1);
    sim.apply({ kind: 'scientist', home: home.id });
    const s = w.scientists.list[0];
    const z = spawnZombie(w, s.x, s.y);
    z.hp = Infinity;
    run(sim, 1);
    assert.equal(w.scientists.list.length, 0);
    assert.equal(w.scientists.lost, 1);
  });
});
