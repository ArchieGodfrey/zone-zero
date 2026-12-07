import type { Body, Point } from '../../core/types.ts';
import type { Illness } from '../city/types.ts';

/** Someone out on foot within their own district, going from one home to another. */
export interface Walker extends Body {
  district: number;
  /** The home they set out from; -1 for passengers just arrived. */
  home: number;
  path: number[] | null;
  pathAt: number;
  heading: number;
  sick: boolean;
}

/** People aboard a vehicle, counted like the people in a home. */
export interface Load {
  healthy: number;
  infected: number;
  ill: Illness[];
}

export type VehicleKind = 'car' | 'bus' | 'train';

export interface Vehicle extends Body {
  kind: VehicleKind;
  /** The line from outside it runs on, by index into the lines; -1 for cars. */
  line: number;
  route: Point[];
  /** The index of the route point it is heading for. */
  at: number;
  heading: number;
  /** The district it set out from (-1: from outside the city), and the one it is bound for. */
  from: number;
  to: number;
  /** The people the sim counts aboard: buses and trains bringing people in, and cars breaking out. */
  load: Load | null;
  /** Someone aboard is visibly sick. */
  sickAboard: boolean;
  /** Breaking out of a quarantine: no border stops it. */
  breakout: boolean;
  /** Checked at a testing booth; and whether that confirmed someone sick aboard. */
  checked: boolean;
  confirmed: boolean;
  /** Seconds left standing at its stop, once there, before it heads back out empty. */
  dwell: number;
  leaving: boolean;
}

/**
 * A way into the city from outside: a railway to a station, an underground station people come up
 * out of, or a bus route in along a main road from the edge of the map.
 */
export interface Line {
  kind: 'train' | 'tube' | 'bus';
  name: string;
  /** From the edge of the map to the stop; empty for an underground station. */
  route: Point[];
  stop: Point;
  district: number;
}

export interface TransportState {
  walkers: Walker[];
  vehicles: Vehicle[];
  lines: Line[];
  /** Homes by district, for picking where walkers set out from and go to. */
  homesBy: number[][];
  walkCarry: number[];
  driveCarry: Map<string, number>;
  /** The street route between each pair of neighbouring districts, found once. */
  roads: Map<string, Point[] | null>;
  /** Doors a walk could not reach, or set out from: not tried again. */
  deadEnds: Set<number>;
  /** Doors walks have set out from and got somewhere: proof each is not shut in. */
  reached: Set<number>;
  nextArrivalAt: number;
  arrivals: number;
  /** People who have come in from outside, and the hidden infected among them. */
  arrived: number;
  imported: number;
  breakoutCarry: number[];
  breakouts: number;
}
