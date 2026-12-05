export const CITY = {
  /** One district per this many km² of map, within these bounds. */
  km2PerDistrict: 0.2,
  minDistricts: 6,
  maxDistricts: 16,
  /** People per km² of city, shared between the homes by floor area. */
  peoplePerKm2: 1800,
  home: { doors: 1, baseHp: 14, hpPerLevel: 4, maxHp: 34 },
  shelter: { m2PerDoor: 600, maxDoors: 4, capacityPerM2Level: 0.08, minCapacity: 10, maxCapacity: 400, hp: 80 },
} as const;
