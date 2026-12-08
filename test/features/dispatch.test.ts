import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fallSick } from '../../src/game/features/infection/api.ts';
import { queueOf } from '../../src/game/features/dispatch/queries.ts';
import { patrolsIn, squadsFor } from '../../src/game/features/measures/queries.ts';
import { awaitingAction, scientistsReady } from '../../src/game/features/scientists/queries.ts';
import { maxSquads, squadsReady } from '../../src/game/features/squads/queries.ts';
import { WARDS } from '../../src/game/features/wards/config.ts';
import { newSim, occupiedHome, run } from '../helpers.ts';

const unwellHomes = (sim: ReturnType<typeof newSim>, n: number) => {
  const w = sim.world;
  const homes = w.city.homes.filter((h) => h.residents > 2 && !h.breached).slice(0, n);
  for (const h of homes) fallSick(w, h, 1);
  return homes;
};

describe('the queue', () => {
  it('sends a queued scientist job to the next one free, first in first', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const homes = unwellHomes(sim, scientistsReady(w) + 2);
    const free = scientistsReady(w);
    for (const h of homes.slice(0, free)) assert.ok(sim.apply({ kind: 'scientist', home: h.id }));
    assert.equal(scientistsReady(w), 0);
    const [a, b] = homes.slice(free);
    assert.ok(sim.apply({ kind: 'queue', job: { kind: 'scientist', home: a.id } }));
    assert.ok(sim.apply({ kind: 'queue', job: { kind: 'scientist', home: b.id } }));
    assert.equal(sim.apply({ kind: 'queue', job: { kind: 'scientist', home: b.id } }), false, 'not twice');
    assert.ok(!awaitingAction(w, a), 'a queued home no longer asks for anything');
    for (let t = 0; t < 600 && queueOf(w, 'scientist').length === 2; t++) run(sim, 1);
    assert.equal(queueOf(w, 'scientist').length, 1, 'one went');
    assert.ok(w.scientists.list.some((s) => s.stops.includes(a.id)), 'the first queued went first');
  });

  it('prioritising re-routes the scientist busy longest, and queues what they had left', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    const homes = unwellHomes(sim, scientistsReady(w) + 2);
    const free = scientistsReady(w);
    for (const [k, h] of homes.slice(0, free).entries()) {
      sim.apply({ kind: 'scientist', home: h.id });
      run(sim, 0.5 + k);
    }
    const first = w.scientists.list[0];
    const extra = homes[free + 1];
    sim.apply({ kind: 'scientist-stop', scientist: first.id, home: extra.id });
    const target = homes[free];
    assert.ok(sim.apply({ kind: 'prioritise', job: { kind: 'scientist', home: target.id } }));
    assert.ok(first.stops.includes(target.id), 'the longest-busy one was re-routed');
    const queued = queueOf(w, 'scientist').map((q) => (q.job as { home: number }).home);
    assert.ok(queued.includes(extra.id), 'their calls left are queued again');
  });

  it('a queued job is paid for when sent, and waits, with one alert, if it cannot be', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
    while (squadsReady(w) > 0) sim.apply({ kind: 'team', district: 0, team: 'foot' });
    const h = occupiedHome(w);
    h.traced = true;
    assert.ok(sim.apply({ kind: 'queue', job: { kind: 'quarantine-home', home: h.id } }));
    w.measures.funds = 0;
    const free = w.squads.list[0];
    sim.apply({ kind: 'behaviour', squad: free.id, mode: 'return' });
    free.dead = true;
    w.squads.list = w.squads.list.filter((s) => !s.dead);
    run(sim, 2);
    assert.equal(queueOf(w, 'squad').length, 1, 'still waiting');
    assert.equal(w.events.entries.filter((e) => e.text.startsWith('Not enough funds to send the queued job')).length, 1);
    run(sim, 2);
    assert.equal(w.events.entries.filter((e) => e.text.startsWith('Not enough funds to send the queued job')).length, 1, 'said once');
    w.measures.funds = WARDS.cost;
    run(sim, 1);
    assert.equal(queueOf(w, 'squad').length, 0, 'sent once it could be paid for');
    assert.equal(w.measures.funds < WARDS.cost, true, 'and paid then');
  });

  it('a curfew needing more squads than are free waits for all of them; prioritising never takes a patrol', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.measures.funds = 1e6;
    const [a, b] = w.city.districts;
    assert.ok(sim.apply({ kind: 'measure', district: a.id, measure: 'curfew', on: true }));
    while (squadsReady(w) > 0) sim.apply({ kind: 'team', district: 0, team: 'foot' });
    assert.equal(sim.apply({ kind: 'measure', district: b.id, measure: 'curfew', on: true }), false);
    assert.ok(sim.apply({ kind: 'queue', job: { kind: 'measure', district: b.id, measure: 'curfew' } }));
    assert.ok(sim.apply({ kind: 'prioritise', job: { kind: 'measure', district: b.id, measure: 'curfew' } }));
    assert.ok(w.measures.byDistrict[b.id].curfew, 'ordered now, with squads re-routed');
    assert.equal(patrolsIn(w, b).length, squadsFor(w, b));
    assert.ok(w.measures.byDistrict[a.id].curfew, 'the other curfew keeps its patrols');
    assert.equal(patrolsIn(w, a).length, squadsFor(w, a));
    assert.equal(queueOf(w, 'squad').length, 0);
    assert.ok(maxSquads(w) >= 0);
  });
});
