import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { VIRUS } from '../../src/game/features/virus/config.ts';
import { virusMod } from '../../src/game/features/virus/queries.ts';
import { spawnZombie } from '../../src/game/features/zombies/api.ts';
import { newSim, run } from '../helpers.ts';

describe('virus', () => {
  it('mutates sooner the more people carry it, each trait making something worse', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    w.zombies.list = [];
    run(sim, 20);
    assert.equal(w.virus.traits.length, 0, 'with nobody infected it holds still');
    for (const h of w.city.homes) h.infected = Math.min(h.residents, 3);
    run(sim, 20);
    assert.ok(w.virus.traits.length >= 1, 'with many infected it mutates');
    assert.ok(w.events.entries.some((e) => e.kind === 'virus'));
  });

  it('applies its traits through modifiers other features read', () => {
    const sim = newSim({ quiet: true });
    const w = sim.world;
    assert.equal(virusMod(w, 'zombieHp'), 1);
    w.virus.traits.push('hardened');
    assert.equal(virusMod(w, 'zombieHp'), VIRUS.traits.hardened.mods.zombieHp);
    assert.equal(spawnZombie(w, 0, 0).hp, 2, 'new zombies take two hits');
  });
});
