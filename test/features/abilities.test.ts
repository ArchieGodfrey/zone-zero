import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ABILITIES, SIREN, STRIKE } from '../../src/game/features/abilities/config.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

describe('abilities', () => {
  it('sends a squad that drives fast to where it was sent, its way drawn', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const to = { x: w.city.hq.x + 150, y: w.city.hq.y };
    assert.ok(sim.apply({ kind: 'squad', at: to }));
    const s = w.squads.list[0];
    assert.ok(s.transit, 'on its way');
    run(sim, 0.1);
    assert.ok(s.path && s.path.length > 0, 'its route is known');
    run(sim, 25);
    assert.ok(!s.transit && Math.hypot(s.x - to.x, s.y - to.y) < 10, 'there within seconds');
  });

  it('sounds a siren that draws the dead in earshot', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const at = { x: w.city.hq.x, y: w.city.hq.y };
    const z = spawnZombie(w, at.x + SIREN.radius * 0.6, at.y);
    w.squads.list = [];
    const before = Math.hypot(z.x - at.x, z.y - at.y);
    assert.ok(sim.apply({ kind: 'siren', at }));
    assert.equal(sim.apply({ kind: 'siren', at }), false, 'cooling down');
    run(sim, 15);
    assert.ok(Math.hypot(z.x - at.x, z.y - at.y) < before - 10, 'it walked towards the siren');
  });

  it('calls a strike that kills everything there after a warning, people included', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    const z = spawnZombie(w, home.x, home.y);
    z.speed = 0;
    w.measures.authority = 1000;
    assert.ok(sim.apply({ kind: 'strike', at: home }));
    run(sim, STRIKE.delay - 1);
    assert.ok(!z.dead, 'a warning first');
    run(sim, 2);
    assert.ok(z.dead);
    assert.equal(home.residents, 0, 'the people there too');
    assert.ok(w.abilities.killed > 0);
  });

  it('builds a barricade the dead have to batter through, paid per cell', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const y = w.city.hq.y + 30;
    const before = w.measures.authority;
    assert.ok(sim.apply({ kind: 'barricade', from: { x: w.city.hq.x - 30, y }, to: { x: w.city.hq.x + 30, y } }));
    const cells = [...w.grid.barricade].filter((b) => b > 0).length;
    assert.ok(cells > 0);
    assert.equal(Math.round(before - w.measures.authority), cells * ABILITIES.barricade.cost);
  });
});

describe('building actions', () => {
  it('evacuates one home to a shelter, and boards up a door', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const home = occupiedHome(w);
    const hp = home.maxHp;
    assert.ok(sim.apply({ kind: 'board-up', building: { kind: 'home', id: home.id } }));
    assert.ok(home.maxHp > hp && home.hp === home.maxHp);
    assert.ok(sim.apply({ kind: 'evacuate-home', home: home.id }));
    assert.equal(home.residents, 0);
    assert.ok(w.city.shelters.some((s) => s.occupants > 0));
  });
});
