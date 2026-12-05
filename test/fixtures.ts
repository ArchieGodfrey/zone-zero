import type { Building, MapData, PoiKind, Pt, Road } from '../src/map/types.ts';

export const BLOCK = 60;
export const RAIL_Y = 270;

const square = (cx: number, cy: number, half: number): Pt[] => [
  [cx - half, cy - half],
  [cx + half, cy - half],
  [cx + half, cy + half],
  [cx - half, cy + half],
  [cx - half, cy - half],
];

/**
 * A street grid with a road every BLOCK metres and one building per block. Around the centre:
 * a hospital, with a supermarket to its east and a police station to its west. `outskirts` adds a
 * fire station and a fuel station in far corners. `railway` runs a line in from the west edge along
 * the middle street to a station halfway across.
 */
export function gridTown(size = 600, outskirts = false, railway = false): MapData {
  const roads: Road[] = [];
  // Each street has a point at every crossing, so the streets join there as real junctions do.
  const along: number[] = [0];
  for (let v = BLOCK / 2; v < size; v += BLOCK) along.push(v);
  along.push(size);
  for (let v = BLOCK / 2; v < size; v += BLOCK) {
    roads.push({ kind: 'minor', pts: along.map((u): Pt => [v, u]), name: `North Street ${v}` });
    roads.push({ kind: 'minor', pts: along.map((u): Pt => [u, v]), name: `East Street ${v}` });
  }
  const middle = Math.floor(size / BLOCK / 2) * BLOCK;
  const special = new Map<string, { poi: PoiKind; name: string }>([
    [`${middle},${middle}`, { poi: 'hospital', name: 'Test Hospital' }],
    [`${middle + BLOCK},${middle}`, { poi: 'supermarket', name: 'Test Market' }],
    [`${middle - BLOCK},${middle}`, { poi: 'police', name: 'Test Police' }],
    ...(outskirts
      ? ([
          [`${BLOCK},${BLOCK}`, { poi: 'fire', name: 'Test Fire Station' }],
          [`${size - 2 * BLOCK},${size - 2 * BLOCK}`, { poi: 'fuel', name: 'Test Garage' }],
        ] as [string, { poi: PoiKind; name: string }][])
      : []),
  ]);
  const buildings: Building[] = [];
  for (let x = BLOCK; x < size; x += BLOCK) {
    for (let y = BLOCK; y < size; y += BLOCK) {
      buildings.push({ pts: square(x, y, 18), levels: 3, ...special.get(`${x},${y}`) });
    }
  }
  return {
    id: 'test',
    name: 'Test Town',
    attribution: '',
    center: { lat: 0, lon: 0 },
    size,
    roads,
    buildings,
    water: [],
    rivers: [],
    parks: [],
    pois: [],
    ...(railway ? { rails: [[[-40, RAIL_Y], [size / 2, RAIL_Y], [size + 40, RAIL_Y]] as Pt[]], stations: [{ x: size / 2, y: RAIL_Y, name: 'Test Central' }] } : {}),
  };
}
