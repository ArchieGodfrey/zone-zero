import type { Body } from '../../core/types.ts';

export type Health = 'healthy' | 'sick';

/** Someone going about their day between two districts, along the streets. */
export interface Commuter extends Body {
  from: number;
  to: number;
  path: number[] | null;
  pathAt: number;
  heading: number;
  health: Health;
}

export interface CommutersState {
  list: Commuter[];
  /** Fractions of a trip carried to the next tick, by district pair (`from,to`). */
  carry: Map<string, number>;
  /** The street route between each pair of neighbouring districts, found once. */
  routes: Map<string, number[] | null>;
}
