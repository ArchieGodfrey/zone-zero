import { buildGrid } from '../src/map/grid.ts';
import { Sim, TICK } from '../src/game/sim.ts';
import type { World } from '../src/game/core/world.ts';
import { gridTown } from './fixtures.ts';

/**
 * A running game on the test town. `quiet` cures patient zero, for tests about something else;
 * `identified` starts with the virus known, as the first samples make it, so testing can be ordered.
 */
export function newSim({ seed = 1, quiet = false, outskirts = false, railway = false, identified = true } = {}): Sim {
  const map = gridTown(600, outskirts, railway);
  const sim = new Sim(map, buildGrid(map), seed);
  sim.apply({ kind: 'begin' });
  sim.world.cure.announced = identified;
  if (quiet) {
    for (const h of sim.world.city.homes) {
      h.infected = 0;
      h.ill = [];
      h.suspect = 0;
    }
    // No services unless a test is about them: someone sick catching a train would end the run.
    for (const s of sim.world.transport.stations) s.nextAt = railway ? 0 : Infinity;
  }
  return sim;
}

export function run(sim: Sim, seconds: number): void {
  for (let t = 0; t < seconds; t += TICK) sim.step(TICK);
}

export const occupiedHome = (w: World, district?: number) => {
  const h = w.city.homes.find((x) => x.residents > 2 && !x.breached && (district === undefined || x.district === district));
  if (!h) throw new Error('no occupied home');
  return h;
};
