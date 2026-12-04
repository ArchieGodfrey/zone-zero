import type { PoiKind } from '../map/types.ts';
import type { StructureKind } from '../sim/config.ts';
import type { HotspotKind } from '../sim/hotspots.ts';
import type { Intent, Resource } from '../sim/types.ts';

export const POI_COLOR: Record<PoiKind, number> = {
  hospital: 0xe05570,
  police: 0x4f7cff,
  fire: 0xff7a3d,
  school: 0xc9a227,
  pharmacy: 0x3ec7a0,
  supermarket: 0x9b6bff,
  hardware: 0xb08a5a,
  fuel: 0xe0604a,
  community: 0x5fc4d8,
};

export type CivilianLook = Intent | 'symptomatic';

export const INTENT_COLOR: Record<CivilianLook, number> = {
  idle: 0xcfc8b8,
  errand: 0xd8cfb8,
  home: 0x8fb8ff,
  shelter: 0x4fd1c5,
  evacuate: 0xffc94d,
  flee: 0xc98bff,
  symptomatic: 0xff9f43,
};

export const RESOURCE_COLOR: Record<Resource, number> = {
  materials: 0xc9a26b,
  rations: 0x7fd47f,
  ammo: 0xf2c94c,
  medicine: 0xff6b8a,
  fuel: 0xff8a4a,
};

export const ALERT_COLOR: Record<HotspotKind, number> = {
  outbreak: 0xe0306a,
  shelter: 0xff4d4d,
  home: 0xff7b54,
  edge: 0xff5a4d,
  squad: 0x4ea8ff,
  barricade: 0xffa040,
  strike: 0xff2020,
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

/** Roof and wall materials; each building picks one of each from its index, so streets look varied. */
export const MATERIALS = {
  roofs: [0x8e4f3d, 0x6b7079, 0x9a8a6c, 0x7d5a47, 0x5d6b64, 0xa59c8b, 0x84483a, 0x737a82],
  walls: [0xc2ad8c, 0xa06e56, 0xcdc4b2, 0x958f86, 0xb48a6a, 0xd3c7ad],
};

/** Multiplied over a home's materials to show its state; white leaves it as built. */
export const HOME_TINT = {
  occupied: 0xffffff,
  shelter: 0xa8e6df,
  evacuate: 0xffd98c,
  empty: 0xa2a6ae,
  breached: 0xb0483a,
  attacked: 0xff7070,
  outside: 0x6a6e75,
  /** Warm light in the windows of occupied homes after dark. */
  lamplight: 0xffd79a,
};

export const COLOR = {
  ground: 0x17191c,
  park: 0x1d3123,
  water: 0x173049,
  border: 0xff4d4d,
  fog: 0x000000,
  zombie: 0xff2d48,
  squad: 0x4ea8ff,
  barricade: 0xb08850,
  barricadeTop: 0xd2aa6c,
  barricadeWeak: 0xd04a3a,
  overrun: 0x6a6d73,
  danger: 0xff4d4d,
  selection: 0xffffff,
  hq: 0xf2c94c,
  checkpoint: 0xf2c94c,
  crew: 0xff9f1c,
  car: 0xe8ecf2,
  van: 0x3c6e9e,
  apc: 0x5a6b45,
  heli: 0x2f3a44,
  decoy: 0xf06a3a,
  lorry: 0x7bd88f,
  bus: 0xf2b134,
};

export const STRUCTURE_COLOR: Record<StructureKind, number> = {
  watchtower: 0x8fd3ff,
  gunNest: 0xff8a3d,
  siren: 0xf2c94c,
  depot: 0x7bd88f,
  testingTent: 0xe8f0ff,
  fieldHospital: 0xff5c7a,
  foodPoint: 0x7fd47f,
  generator: 0xffe27a,
  noiseTrap: 0xffa040,
};

export const toCss = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

export function shade(color: number, factor: number): number {
  const r = Math.min(255, Math.round(((color >> 16) & 0xff) * factor));
  const g = Math.min(255, Math.round(((color >> 8) & 0xff) * factor));
  const b = Math.min(255, Math.round((color & 0xff) * factor));
  return (r << 16) | (g << 8) | b;
}
