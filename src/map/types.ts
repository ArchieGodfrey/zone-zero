export type Pt = [number, number];

export type RoadKind = 'major' | 'minor' | 'local' | 'path';
export type PoiKind =
  | 'hospital'
  | 'police'
  | 'fire'
  | 'school'
  | 'pharmacy'
  | 'supermarket'
  | 'hardware'
  | 'fuel'
  | 'community';

export interface Road {
  kind: RoadKind;
  pts: Pt[];
  name?: string;
}

export interface Building {
  pts: Pt[];
  levels: number;
  poi?: PoiKind;
  name?: string;
}

export interface River {
  width: number;
  pts: Pt[];
}

/** A railway station, where trains from outside the city stop. */
export interface Station {
  x: number;
  y: number;
  name?: string;
}

/** A point of interest that couldn't be matched to a building, so it can't become a shelter. */
export interface Poi {
  kind: PoiKind;
  x: number;
  y: number;
  name?: string;
}

/** Coordinates are metres from the map's north-west corner: x east, y south. */
export interface MapData {
  id: string;
  name: string;
  attribution: string;
  center: { lat: number; lon: number };
  size: number;
  roads: Road[];
  buildings: Building[];
  water: Pt[][];
  rivers: River[];
  parks: Pt[][];
  pois: Poi[];
  /** Railway lines above ground, and stations: absent from maps fetched before they were added. */
  rails?: Pt[][];
  stations?: Station[];
}

export interface MapEntry {
  id: string;
  name: string;
}
