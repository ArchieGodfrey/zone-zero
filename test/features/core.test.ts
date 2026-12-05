import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildGrid } from '../../src/map/grid.ts';
import { Sim, TICK } from '../../src/game/sim.ts';
import { clockText } from '../../src/game/core/clock.ts';
import { gridTown } from '../fixtures.ts';
import { newSim, run } from '../helpers.ts';

const fingerprint = (sim: Sim) => {
  const w = sim.world;
  return JSON.stringify({
    ticks: w.ticks,
    infected: w.city.homes.reduce((n, h) => n + h.infected, 0),
    zombies: w.zombies.list.map((z) => [z.x.toFixed(3), z.y.toFixed(3)]),
    authority: w.measures.authority.toFixed(4),
  });
};

describe('core', () => {
  it('stands still on the briefing until the run begins', () => {
    const map = gridTown();
    const sim = new Sim(map, buildGrid(map), 1);
    sim.step(TICK);
    assert.equal(sim.world.t, 0);
    assert.equal(clockText(sim.world), '08:00');
    sim.apply({ kind: 'begin' });
    sim.step(TICK);
    assert.ok(sim.world.t > 0);
  });

  it('plays out identically for the same seed and the same actions', () => {
    const play = () => {
      const sim = newSim({ seed: 9 });
      run(sim, 20);
      sim.apply({ kind: 'measure', district: 0, measure: 'curfew', on: true });
      run(sim, 60);
      return fingerprint(sim);
    };
    assert.equal(play(), play());
  });

  it('can rebuild a run from its action log', () => {
    const live = newSim({ seed: 12 });
    run(live, 10);
    live.apply({ kind: 'team', district: 1, team: 'car' });
    run(live, 40);
    const replayed = Sim.replay(gridTown(), 12, live.log, live.world.ticks);
    assert.equal(fingerprint(replayed), fingerprint(live));
  });
});

describe('the log', () => {
  it('keeps the results of the player\'s own actions out of the alerts', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    sim.apply({ kind: 'measure', district: 0, measure: 'testing', on: true });
    const last = w.events.entries[w.events.entries.length - 1];
    assert.equal(last.quiet, true);
  });
});
