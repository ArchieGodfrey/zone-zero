import type { PoiKind } from '../map/types.ts';

export const POI_COLOR: Record<PoiKind, number> = {
  hospital: 0xe05570,
  police: 0x4f7cff,
  fire: 0xff7a3d,
  school: 0xc9a227,
  pharmacy: 0x5a9fd6,
  supermarket: 0x9b6bff,
  hardware: 0xb08a5a,
  fuel: 0xe0604a,
  community: 0x5fc4d8,
};

/** The look of the city itself: earthy ground, real materials, nothing that reads as a road atlas. */
export const WORLD = {
  sky: 0x0d1015,
  ground: 0x2f3a2a,
  park: 0x3d5a2e,
  parkEdge: 0x2b4220,
  water: 0x1f4a63,
  shore: 0x3f7591,
  pavement: 0x5b5a55,
  road: 0x33363b,
  majorRoad: 0x2e3135,
  roadMarking: 0xb8a878,
  path: 0x7a6c55,
  treeCanopy: [0x2f5a2c, 0x3b6a33, 0x2a4e2a, 0x45733a],
  treeTrunk: 0x4a3626,
};

/**
 * Roof and wall materials; each building picks one of each from its index, so streets look varied.
 * Nothing green or olive: green is how a confirmed sick home reads, so it must stand alone.
 */
export const MATERIALS = {
  roofs: [0x8e4f3d, 0x6b7079, 0x9a8273, 0x7d5a47, 0x6e6266, 0xa59a94, 0x84483a, 0x737a82],
  walls: [0xc2ad8c, 0xa06e56, 0xcdc4b2, 0x958f86, 0xb48a6a, 0xd3c7ad],
};

/** Multiplied over a home's materials to show its state; white leaves it as built. */
export const HOME_TINT = {
  occupied: 0xffffff,
  empty: 0xa2a6ae,
  breached: 0xb0483a,
  sick: 0x3dff4a,
  unwell: 0xffa424,
  testCentre: 0x5fc8ff,
  /** A hospital that could take a lab, picked out once its marker has shrunk. */
  hospital: 0xff5c86,
};

/** States painted over a building's own materials rather than tinting them, so they stand out from any street. */
export const PAINTED = new Set<number>([HOME_TINT.sick, HOME_TINT.unwell, HOME_TINT.testCentre, HOME_TINT.hospital]);
/** How much of a painted state's colour covers the building. */
export const PAINT_SHARE = 0.8;

export const COLOR = {
  zombie: 0xff2d48,
  squad: 0x4ea8ff,
  selection: 0xffffff,
  /** The UI's accent yellow (style.css `--accent`); the picked district's border and ground fill. */
  accent: 0xe8de34,
  hq: 0xf2c94c,
  danger: 0xff4d4d,
  quarantine: 0xff4d4d,
  curfew: 0xffc94d,
  testing: 0x7fd3ff,
  cured: 0x7bd88f,
  healthy: 0xf4f8ff,
  /** Confirmed sick: tested, isolated at home. */
  sick: 0x6cff5a,
  /** Showing symptoms nobody has confirmed. */
  unwell: 0xffb340,
  scientist: 0x5fe0d0,
  /** Barricade planks across a fortified district's perimeter: pale wood against the dark streets. */
  barricade: 0xd9cba8,
  /** Sound the dead can hear: gunfire, blasts, sirens. */
  noise: 0xb36bff,
};

export const toCss = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

export function shade(color: number, factor: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((color & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}
