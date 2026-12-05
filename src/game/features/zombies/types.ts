import type { SpatialHash } from '../../core/spatial.ts';
import type { Body } from '../../core/types.ts';
import type { Siren } from '../abilities/types.ts';
import type { Building } from '../city/types.ts';

export interface Zombie extends Body {
  hp: number;
  speed: number;
  cooldown: number;
  heading: number;
  target: Building | null;
  path: number[] | null;
  pathAt: number;
  /** When it last got further along its path, to unstick it from a corner. */
  movedAt: number;
  /** The siren it is walking to, if one is sounding nearby. */
  luredTo?: Siren;
}

export interface ZombiesState {
  list: Zombie[];
  hash: SpatialHash<Zombie>;
  killed: number;
}
