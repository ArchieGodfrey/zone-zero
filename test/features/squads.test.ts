import { SQUADS } from '../../src/game/features/squads/config.ts';
import { squadsReady } from '../../src/game/features/squads/queries.ts';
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

  it('go where they are directed as they are, in their car, then patrol from there', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const s = createSquad(w, w.city.hq);
    run(sim, 1);
    const to = { x: w.city.hq.x + 90, y: w.city.hq.y };
    assert.ok(sim.apply({ kind: 'move', squads: [s.id], to }));
    assert.equal(s.parked, null, 'still in its car');
    let closest = Infinity;
    for (let t = 0; t < 60 && s.walk; t += 0.5) {
      run(sim, 0.5);
      closest = Math.min(closest, Math.hypot(s.x - to.x, s.y - to.y));
    }
    assert.ok(closest < 12, `got there (${closest.toFixed(1)} m)`);
    assert.notEqual(s.hunt, null, 'then patrols the district it is in');
  });

  it('patrol from a siren goes back to the vehicle first', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const s = createSquad(w, w.city.hq);
    run(sim, 1);
    sim.apply({ kind: 'behaviour', squad: s.id, mode: 'siren' });
    assert.ok(s.parked);
    sim.apply({ kind: 'behaviour', squad: s.id, mode: 'hunt' });
    for (let t = 0; t < 120 && s.parked; t++) run(sim, 1);
    assert.equal(s.parked, null, 'back in its car');
  });

  it('sound a siren where they stand, out of their vehicle', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const s = createSquad(w, w.city.hq);
    run(sim, 1);
    assert.ok(sim.apply({ kind: 'behaviour', squad: s.id, mode: 'siren' }));
    run(sim, 1);
    assert.ok(s.parked && s.siren);
    assert.ok(w.noise.list.some((n) => n.kind === 'siren' && n.source === s.id));
  });

  it('as a response team, hunt the dead across their district', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1000;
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
    w.measures.funds = 1e6;
    assert.equal(sim.apply({ kind: 'team', district: 0, team: 'heli' }), false, 'helicopters start locked');
    w.measures.funds = ARMY.unlocks.armour.cost - 1;
    assert.equal(sim.apply({ kind: 'unlock', id: 'armour' }), false, 'not enough authority');
    w.measures.funds = ARMY.unlocks.armour.cost + ARMY.unlocks.heli.cost + MEASURES.teams.heli.cost;
    assert.equal(sim.apply({ kind: 'unlock', id: 'heli' }), false, 'its tier is not open yet');
    assert.ok(sim.apply({ kind: 'unlock', id: 'armour' }));
    assert.ok(sim.apply({ kind: 'unlock', id: 'heli' }), 'taking something in tier I opens tier II');
    assert.equal(w.measures.funds, MEASURES.teams.heli.cost);
    assert.ok(sim.apply({ kind: 'team', district: 0, team: 'heli' }));
  });

  it('has only so many squads, more as the unlocks go on, and loses them for good', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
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
    w.measures.funds = 1e6;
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

  it('rests at the command post when it comes back hurt, before it can be sent again', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
    sim.apply({ kind: 'team', district: 0, team: 'car' });
    const s = w.squads.list[0];
    const ready = squadsReady(w);
    s.hp = 6;
    sim.apply({ kind: 'behaviour', squad: s.id, mode: 'return' });
    for (let t = 0; t < 600 && !s.dead; t++) run(sim, 1);
    assert.equal(squadsReady(w), ready, 'back, but resting');
    run(sim, SQUADS.hp * SQUADS.healSecondsPerHp);
    assert.equal(squadsReady(w), ready + 1, 'well again');
  });
});
