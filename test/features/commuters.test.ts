import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { newSim, run } from '../helpers.ts';

describe('commuters', () => {
  it('walk between neighbouring districts along the streets, the sick among them', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    for (const h of w.city.homes) if (h.district === 0) {
      h.sick = Math.floor(h.residents / 2);
      h.residents -= h.sick;
    }
    run(sim, 60);
    assert.ok(w.commuters.list.length > 0, 'people are out');
    assert.ok(w.commuters.list.every((c) => w.city.districts[c.from].neighbours.includes(c.to)));
    assert.ok(w.commuters.list.some((c) => c.from === 0 && c.health === 'sick'), 'the sick go about too');
  });

  it('stop at a quarantined border', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    run(sim, 30);
    const d = w.city.districts[0];
    sim.apply({ kind: 'measure', district: d.id, measure: 'quarantine', on: true });
    run(sim, 1);
    assert.ok(w.commuters.list.every((c) => c.from !== d.id && c.to !== d.id));
    run(sim, 30);
    assert.ok(w.commuters.list.every((c) => c.from !== d.id && c.to !== d.id), 'nobody new crosses it');
  });
});
