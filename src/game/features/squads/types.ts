import type { Body, Point } from '../../core/types.ts';

export interface Squad extends Body {
  hp: number;
  cooldown: number;
  heading: number;
  /** Where it holds when it has nothing to shoot and no district to hunt. */
  post: Point;
  /** The district it hunts the dead in, if it is a response team. */
  hunt: number | null;
  path: number[] | null;
  pathAt: number;
  /** When it last planned a path, so hunting replans now and then rather than every tick. */
  plannedAt: number;
  /** Driving to where it was sent: fast, and not stopping to fight until it gets there. */
  transit: boolean;
}

export interface Shot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
}

export interface SquadsState {
  list: Squad[];
  shots: Shot[];
}
