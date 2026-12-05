import type { Point } from '../../core/types.ts';

export type AbilityId = 'squad' | 'siren' | 'strike' | 'barricade';

export interface Strike extends Point {
  /** When it lands. */
  at: number;
}

export interface Siren extends Point {
  until: number;
}

export interface AbilitiesState {
  /** When each ability can next be used. */
  readyAt: Record<AbilityId, number>;
  strikes: Strike[];
  sirens: Siren[];
  /** Barricades on the map, by cell: how much battering each has left. */
  barricadeVersion: number;
  /** People killed by strikes, for the record. */
  killed: number;
}
