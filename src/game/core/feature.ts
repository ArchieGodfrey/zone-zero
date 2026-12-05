import type { World } from './world.ts';

/**
 * One system of the game. A feature sets up its part of the world, advances it each tick, and
 * handles its own actions; features see each other only through world state and exported queries.
 */
export interface Feature {
  name: string;
  init?(w: World): void;
  tick?(w: World, dt: number): void;
}
