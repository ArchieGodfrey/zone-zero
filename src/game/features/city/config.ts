export const CITY = {
  /** One district per this many km² of map, within these bounds. */
  km2PerDistrict: 0.35,
  minDistricts: 6,
  maxDistricts: 8,
  /** Rounds settling each district's seed into its middle, then evening out their sizes. */
  settleRounds: 2,
  evenRounds: 12,
  /** A district under this share of the average is folded into a neighbour. */
  minDistrictShare: 0.5,
  /** The map's edge, this deep (and no more than this share of its width), is haze: its buildings stand empty and belong to no district. */
  outskirtsM: 120,
  outskirtsShare: 0.075,
  /** People per km² of city, shared between the homes by floor area. */
  peoplePerKm2: 1800,
  home: { doors: 1, baseHp: 24, hpPerLevel: 6, maxHp: 50 },
  shelter: { m2PerDoor: 600, maxDoors: 4, capacityPerM2Level: 0.08, minCapacity: 10, maxCapacity: 400, hp: 80 },
} as const;
