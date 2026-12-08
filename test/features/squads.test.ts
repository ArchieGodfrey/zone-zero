import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { damageSquad } from '../../src/game/features/squads/api.ts';
import { createSquad } from '../../src/game/features/squads/api.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { ARMY } from '../../src/game/features/squads/config.ts';
import { MEASURES } from '../../src/game/features/measures/config.ts';
import { maxSquads } from '../../src/game/features/squads/queries.ts';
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
    const at = { x: z.x, y: z.y };
    assert.ok(sim.apply({ kind: 'team', district: d.id, team: 'car' }));
    // Held where it stands: even a still zombie is nudged along when stuck.
    for (let t = 0; t < 300 && !z.dead; t++) {
      Object.assign(z, at);
      run(sim, 1);
    }
    assert.ok(z.dead, 'the team found it');
  });
});

describe('the army', () => {
  it('buys unlocks with authority, tier by tier', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    assert.equal(sim.apply({ kind: 'team', district: 0, team: 'heli' }), false, 'helicopters start locked');
    w.measures.authority = ARMY.unlocks.armour.cost - 1;
    assert.equal(sim.apply({ kind: 'unlock', id: 'armour' }), false, 'not enough authority');
    w.measures.authority = ARMY.unlocks.armour.cost + ARMY.unlocks.heli.cost + MEASURES.teams.heli.cost;
    assert.equal(sim.apply({ kind: 'unlock', id: 'heli' }), false, 'its tier is not open yet');
    assert.ok(sim.apply({ kind: 'unlock', id: 'armour' }));
    assert.ok(sim.apply({ kind: 'unlock', id: 'heli' }), 'taking something in tier I opens tier II');
    assert.equal(w.measures.authority, MEASURES.teams.heli.cost);
    assert.ok(sim.apply({ kind: 'team', district: 0, team: 'heli' }));
  });

  it('has only so many squads, more as the unlocks go on, and loses them for good', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    for (let k = 0; k < ARMY.startSquads; k++) assert.ok(sim.apply({ kind: 'team', district: 0, team: 'car' }));
    assert.equal(sim.apply({ kind: 'team', district: 0, team: 'car' }), false);
    sim.apply({ kind: 'unlock', id: 'extraSquad' });
    assert.equal(maxSquads(w), ARMY.startSquads + 2, 'one bought, and one for reaching tier II');
    assert.ok(sim.apply({ kind: 'team', district: 0, team: 'car' }));
    const s = w.squads.list[0];
    damageSquad(w, s, 1e6);
    assert.equal(w.squads.lost, 1);
    assert.equal(maxSquads(w), ARMY.startSquads + 1, 'gone for good');
  });
});

describe('squad behaviour', () => {
  it('hunts, holds where it stands, or stands down and leaves the field', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.authority = 1e6;
    sim.apply({ kind: 'team', district: 0, team: 'foot' });
    const s = w.squads.list[0];
    run(sim, 5);
    assert.ok(sim.apply({ kind: 'behaviour', squad: s.id, mode: 'hold' }));
    assert.equal(s.hunt, null);
    assert.deepEqual(s.post, { x: s.x, y: s.y });
    assert.ok(sim.apply({ kind: 'behaviour', squad: s.id, mode: 'return' }));
    for (let t = 0; t < 600 && !s.dead; t++) run(sim, 1);
    assert.ok(s.dead, 'it left the field');
    assert.ok(!w.events.entries.some((e) => e.text.includes('overrun')), 'without being overrun');
  });
});
