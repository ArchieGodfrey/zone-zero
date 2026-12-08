import type { Pt, PoiKind } from '../../../map/types.ts';

export interface District {
  id: number;
  name: string;
  x: number;
  y: number;
  cells: number;
  neighbours: number[];
}

/**
 * Someone who has fallen sick: since when, and when they will turn. Their symptoms show; only a
 * test (or being bitten in plain sight) confirms it, and the confirmed are isolated at home.
 */
export interface Illness {
  since: number;
  turnsAt: number;
  confirmed: boolean;
}

export interface Home {
  id: number;
  x: number;
  y: number;
  cell: number;
  pts: Pt[];
  levels: number;
  doors: number[];
  district: number;
  /** Healthy people inside. */
  residents: number;
  /** Infected people inside who show nothing yet: nobody knows who until they are tested or fall sick. */
  infected: number;
  /** People inside who have fallen sick: everyone knows, and each turns at their own time. */
  ill: Illness[];
  /** Of the residents, those unwell with something else: they look the same until a sample is tested. */
  suspect: number;
  /** Someone from here tested positive: the household is a known case, to be taken into quarantine. */
  traced: boolean;
  hp: number;
  maxHp: number;
  breached: boolean;
}

export interface Shelter {
  id: number;
  kind: PoiKind;
  name: string;
  x: number;
  y: number;
  pts: Pt[];
  levels: number;
  doors: number[];
  district: number;
  capacity: number;
  occupants: number;
  infected: number;
  ill: Illness[];
  hp: number;
  maxHp: number;
  overrun: boolean;
}

/** A building people live or shelter in. */
export type Building = { kind: 'home'; home: Home } | { kind: 'shelter'; shelter: Shelter };

export interface CityState {
  districts: District[];
  /** The district of every cell, or -1 for water and the map's edge. */
  districtOf: Int16Array;
  homes: Home[];
  shelters: Shelter[];
  /** The home whose door is at each cell, or -1. */
  homeDoorOf: Int32Array;
  /** The shelter whose door is at each cell, or -1. */
  shelterDoorOf: Int32Array;
  /** Buildings out in the haze at the map's edge: drawn, but nobody lives there and nothing happens to them. */
  scenery: { pts: Pt[]; levels: number }[];
  /** The command post: where squads come from. */
  hq: { x: number; y: number };
  startPopulation: number;
}
