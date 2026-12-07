import type { SpatialHash } from '../../core/spatial.ts';
import type { Body } from '../../core/types.ts';
import type { Building } from '../city/types.ts';

export interface Zombie extends Body {
  hp: number;
  speed: number;
  cooldown: number;
  heading: number;
  target: Building | null;
  path: number[] | null;
  pathAt: number;
  /** The noise it is going to, by id; 0 when it hears none. */
  heard: number;
  /** The cell it is making for, while it follows a noise. */
  goal: number;
  /** When it last got further along its path, to unstick it from a corner. */
  movedAt: number;
}

export interface ZombiesState {
  list: Zombie[];
  hash: SpatialHash<Zombie>;
  killed: number;
}
