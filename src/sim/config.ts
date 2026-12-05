/** Every gameplay tunable lives here; DESIGN.md explains the intent behind the numbers. */
import type { PoiKind } from '../map/types.ts';
import type { Cost, Resource, Stock } from './types.ts';

export const TICK = 1 / 20;
export const DEMOLISH_RADIUS = 4.5;
export const SHOT_TTL = 0.12;
/** Shared per-tick budget, in expanded cells, for rebuilding pathfinding maps. */
export const FIELD_BUDGET_PER_TICK = 60_000;

export const STARTING_STOCK: Stock = { materials: 400, rations: 120, ammo: 220, medicine: 10, fuel: 120 };

export const COST = {
  barricade: { materials: 3 },
  checkpoint: { materials: 60 },
  squad: { materials: 80, ammo: 40 },
} satisfies Record<string, Cost>;

export const BARRICADE = { hp: 30, bashCost: 600, weakBelow: 10 } as const;

export const ZOMBIE = {
  speed: [1.1, 1.9],
  senseCost: 1100,
  fieldInterval: 0.5,
  biteRange: 1.2,
  lungeRange: 5,
  attackCooldown: 1,
  /** Head start subtracted from a zombie's reach toward occupied homes: survivors in hiding keep quiet, so only the dead close by find them. */
  homeStealthCost: 950,
  shelterNoiseCost: 450,
  /** Aimless zombies this close to the map's edge turn back inward. */
  wanderEdgeMetres: 40,
  /** …unless there are this few, when they may drift off it. */
  hordePressureAt: 40,
} as const;

export const CIVILIAN = {
  walk: 1.4,
  wander: 0.5,
  run: [2.0, 2.9],
  symptomaticSlowdown: 0.35,
  awareRadius: 20,
  awareCheckEveryTicks: 10,
  incubation: [6, 14],
  symptomaticAt: 3,
  densityPerKm2: 1800,
  /** Share of homes, and of the people who lived in them, still holding out when the run begins. */
  survivorShare: 0.15,
  /** The city has fallen: few survivors are out in the open when the run begins. */
  streetShare: 0.03,
  maxStreetOnSpawn: 900,
  idleSeconds: [5, 25],
  fleeSeconds: 4,
  fleeLookRadius: 30,
} as const;

export const HOME = {
  /** Front doors per home; zombies break in and residents come and go only there. */
  doors: 1,
  /** Survivors have had a week to barricade themselves in. */
  baseHp: 30,
  hpPerLevel: 10,
  maxHp: 120,
  releaseInterval: 0.6,
  /** Survivors in hiding still slip out for supplies now and then, at this rate per person per second, less by night. */
  errandPerSec: 0.00008,
  /** How long someone is out on an errand before they head home. */
  errandStay: [20, 60] as [number, number],
  /** Homes this far beyond a running outbreak's edge keep their people in. */
  errandOutbreakClearance: 200,
  breachZombieShare: 0.35,
  maxBreachZombies: 8,
  maxBreachSurvivors: 20,
} as const;

export const SQUAD = {
  hp: 8,
  magazine: 30,
  /** Spare ammo carried beyond the magazine; topped up at any building with ammo nearby. */
  pack: 60,
  reload: 0.7,
  accuracy: 0.65,
  range: 24,
  reloadPerSec: 2,
  rationsPerSec: 0.02,
  overrunZombies: 2,
  speed: 3.0,
  /** How far from its post a defending squad will roam to hunt. */
  leash: 120,
  huntCost: 900,
  arriveRadius: 0.8,
  disbandRefund: 0.5,
  carry: 60,
  loadSeconds: 3,
  minPickup: 15,
  defendSpacing: 7,
  /** Hunting squads strafe at this share of their speed while firing, backing off inside strafeMinRange. */
  strafeSpeed: 0.5,
  strafeMinRange: 8,
  /** With fall back on, a squad this hurt (share of max HP) retreats to the nearest base. */
  fallBackAt: 0.35,
  /** HP regained per second at a base, once nothing has hit it for healDelay seconds. */
  healPerSec: 0.15,
  healDelay: 5,
  baseRadius: 15,
} as const;

export const SHELTER = {
  /** One entrance per this much footprint, up to maxDoors. */
  m2PerDoor: 600,
  maxDoors: 4,
  capacityPerM2Level: 0.08,
  minCapacity: 10,
  maxCapacity: 400,
  baseHp: 120,
  wallsHpBonus: 0.75,
  maxWalls: 3,
  maxGuards: 3,
  regenPerSec: 0.5,
  regenDelay: 6,
  guardRange: 22,
  guardReload: [1.4, 1.0, 0.7],
  guardAccuracy: 0.6,
  insideOutbreakShare: 0.3,
  overrunZombieShare: 0.5,
  maxSpawnOnOverrun: 40,
  maxSurvivorsOnOverrun: 80,
  attackAlertInterval: 15,
  rationsPerOccupantPerSec: 0.003,
  starvingLeavePerSec: 0.15,
  stockCap: 150,
  /** Output scales with building size relative to this capacity (between 0.3× and 2×)… */
  productionReferenceCapacity: 100,
  /** …and with staffing: an empty building runs at unstaffedShare, full output at fullStaff people. */
  unstaffedShare: 0,
  fullStaff: 20,
  trickleShare: 0.3,
  trickleSafeRadius: 30,
  fireCrewRadius: 90,
  fireCrewRepairPerSec: 0.5,
  fireCrewCells: 20,
  wallsCost: [{ materials: 60 }, { materials: 120 }, { materials: 200 }] as Cost[],
  guardsCost: [
    { materials: 60, ammo: 30 },
    { materials: 100, ammo: 30 },
    { materials: 160, ammo: 30 },
  ] as Cost[],
  screeningCost: { materials: 50 } as Cost,
  dispensaryCost: { materials: 60, medicine: 5 } as Cost,
  floodlightsCost: { materials: 50 } as Cost,
  repairPerHp: 0.5,
  reclaimShare: 0.75,
} as const;

/**
 * What each kind of building starts with, per place of capacity (one person it can shelter).
 * Nothing is produced: stores only run down, so what matters is moving them to where they're needed.
 */
export const STORES: Partial<Record<PoiKind, Partial<Record<Resource, number>>>> = {
  supermarket: { rations: 4, fuel: 0.3 },
  school: { rations: 1, materials: 0.5 },
  community: { rations: 0.5, materials: 0.5 },
  hardware: { materials: 8, fuel: 1 },
  fire: { materials: 3, fuel: 1 },
  police: { ammo: 3 },
  pharmacy: { medicine: 1.5 },
  hospital: { medicine: 2 },
  fuel: { fuel: 15 },
};

/** Every shelter keeps a small larder, per place of capacity, on top of its kind's stores. */
export const LARDER_RATIONS = 0.5;

/** Moving supplies between buildings. */
export const SUPPLY = {
  /** A shelter wants food for this many seconds of its current headcount (half a day). */
  rationHorizon: 360,
  /** What home keeps on hand for orders before taking in more. */
  hq: { materials: 300, ammo: 150, rations: 150, medicine: 40, fuel: 120 } as Stock,
  depot: { materials: 0, ammo: 80, rations: 30, medicine: 10, fuel: 60 } as Stock,
  /** Stocked structures want what they use. */
  structure: { gunNest: { ammo: 60 }, fieldHospital: { medicine: 20 }, foodPoint: { rations: 60 } } as Partial<Record<StructureKind, Partial<Stock>>>,
  /** A treating shelter keeps medicine, an armed one ammo. */
  shelterMedicine: 20,
  shelterAmmo: 30,
  /** Stranded vehicles ask for this much fuel. */
  strandedFuel: 20,
  /** Trips smaller than this aren't worth a lorry. */
  minTrip: 8,
  planEvery: 2,
  /** Squads and vehicles top up from any building's store within this distance. */
  resupplyRadius: 22,
  loadSeconds: 3,
  /** How much each priority setting scales a building's wants: off, normal, high. */
  priorityScale: [0, 1, 2] as const,
} as const;

/** The resource a kind of building is known for, for supply runs and labels. */
export const PRODUCTION: Partial<Record<PoiKind, { resource: Resource; perSec: number }>> = {
  supermarket: { resource: 'rations', perSec: 0.9 },
  school: { resource: 'rations', perSec: 0.15 },
  hardware: { resource: 'materials', perSec: 1.0 },
  fire: { resource: 'materials', perSec: 0.2 },
  police: { resource: 'ammo', perSec: 0.5 },
  pharmacy: { resource: 'medicine', perSec: 0.15 },
  hospital: { resource: 'medicine', perSec: 0.08 },
  fuel: { resource: 'fuel', perSec: 0.5 },
};

/** Kinds that produce without anyone sheltering there (fuel pumps run themselves), as a share of full output. */
export const UNSTAFFED_OUTPUT: Partial<Record<PoiKind, number>> = { fuel: 0.6 };

/** Work crews: engineers who walk out from HQ or a depot to build what you order. */
export const CREW = {
  starting: 2,
  cost: { materials: 40 } as Cost,
  hp: 4,
  speed: 3.2,
  /** Seconds of work per barricade cell. */
  barricadeWork: 1.2,
} as const;

export type StructureKind = 'watchtower' | 'gunNest' | 'siren' | 'depot' | 'testingTent' | 'fieldHospital' | 'foodPoint' | 'generator' | 'noiseTrap';

export const STRUCTURES: Record<StructureKind, { cost: Cost; work: number; hp: number }> = {
  watchtower: { cost: { materials: 50 }, work: 14, hp: 20 },
  gunNest: { cost: { materials: 60, ammo: 20 }, work: 12, hp: 16 },
  siren: { cost: { materials: 25 }, work: 5, hp: 6 },
  depot: { cost: { materials: 80 }, work: 20, hp: 30 },
  testingTent: { cost: { materials: 50, medicine: 5 }, work: 10, hp: 12 },
  fieldHospital: { cost: { materials: 80, medicine: 10 }, work: 18, hp: 20 },
  foodPoint: { cost: { materials: 40, rations: 30 }, work: 8, hp: 12 },
  generator: { cost: { materials: 60, fuel: 20 }, work: 10, hp: 14 },
  noiseTrap: { cost: { materials: 20 }, work: 5, hp: 8 },
};

/** How each kind of squad differs from a regular one. */
export const SQUAD_ROLES = {
  regular: { hp: 8, range: 24, accuracy: 0, reload: 1, speed: 1, cost: null as Cost | null },
  militia: { hp: 5, range: 20, accuracy: -0.2, reload: 1.2, speed: 1, cost: { materials: 40, ammo: 20 } as Cost },
  sniper: { hp: 5, range: 60, accuracy: 0.25, reload: 3, speed: 0.8, cost: { materials: 90, ammo: 40 } as Cost },
  k9: { hp: 6, range: 18, accuracy: -0.1, reload: 1.2, speed: 1.15, cost: { materials: 70, ammo: 20 } as Cost },
} as const;

/** K9 teams: how close they need to be to smell a carrier on the street or in a home. */
export const K9 = { streetRadius: 14, homeRadius: 22 } as const;

/** Command abilities: costs and cooldowns (seconds). */
export const ABILITY = {
  radio: { cost: {} as Cost, cooldown: 180, relief: 18 },
  fireworks: { cost: { materials: 10 } as Cost, cooldown: 60, seconds: 20, panic: 4 },
  firebreak: { cost: { materials: 30 } as Cost, cooldown: 0 },
  closeBridge: { cost: { materials: 6 } as Cost, cooldown: 0, searchRadius: 40 },
  vaccinate: { cost: { medicine: 20 } as Cost, cooldown: 30, radius: 60 },
} as const;

/** What the support structures do, per second unless noted. */
export const SUPPORT = {
  testingTent: { radius: 12, detect: 0.8 },
  fieldHospital: { radius: 18, curesPerSec: 0.25 },
  foodPoint: { panicReliefPerSec: 0.08, rationsPerSec: 0.03 },
  generator: { vision: 45 },
  noiseTrap: { every: 60, sounds: 10 },
} as const;
export const CHECKPOINT_WORK = 12;

export const WATCHTOWER = { vision: 70 } as const;
export const GUN_NEST = { range: 26, reload: 0.9, accuracy: 0.6 } as const;
/** Roughly how far a siren carries along streets, for the placement preview. */
export const SIREN_PREVIEW_M = 400;

/** A siren draws every zombie within earshot for its duration, then falls silent and is removed. */
export const SIREN = { seconds: 60, reachCost: 1600, recharge: 120 } as const;

export type VehicleKind = 'car' | 'van' | 'bus' | 'apc' | 'heli' | 'decoy' | 'lorry';

/** Every vehicle carries its own fuel and refills at any building with fuel nearby. */
export const FUEL_TANK = 40;
/** Patrol cars carry their own ammo, topped up the same way. */
export const CAR_AMMO = 40;

export const VEHICLES = {
  car: {
    cost: { materials: 40, fuel: 20 } as Cost,
    speed: 9,
    hp: 4,
    vision: 55,
    fuelPerSec: 0.03,
    patrolRadius: 90,
    patrolPause: 4,
    /** Two officers with sidearms: the car stops to shoot anything this close. */
    gun: { range: 18, reload: 1.2, accuracy: 0.45 },
    /** Driving into a zombie kills it but dents the car: this much HP per zombie, within this reach. */
    ram: { reach: 2.4, damage: 0.5 },
  },
  /** Carries one squad; comes with a squad aboard when commissioned. */
  van: { cost: { materials: 60, fuel: 25 } as Cost, speed: 8, hp: 12, vision: 30, fuelPerSec: 0.04, boardRange: 10 },
  /** Armoured carrier: a van that can take a beating and run zombies down. */
  apc: { cost: { materials: 150, fuel: 40 } as Cost, speed: 7, hp: 24, vision: 35, fuelPerSec: 0.06, ramDamage: 0.1 },
  /** Flies straight over everything; lifts people off a shelter or carries a squad. */
  heli: { cost: { materials: 200, fuel: 60 } as Cost, speed: 18, hp: 8, vision: 70, fuelPerSec: 0.15, capacity: 12 },
  /** Drives with its siren on: zombies follow it. */
  decoy: { cost: { materials: 30, fuel: 15 } as Cost, speed: 8, hp: 3, vision: 30, fuelPerSec: 0.03 },
  /** Unarmed and slow, it moves supplies between buildings by itself (see supplies.ts). */
  lorry: { cost: { materials: 70, fuel: 20 } as Cost, speed: 7, hp: 8, vision: 20, fuelPerSec: 0.04, capacity: 60 },
  bus: { cost: { materials: 80, fuel: 30 } as Cost, speed: 6.5, hp: 10, vision: 25, fuelPerSec: 0.05, capacity: 30, loadPerSec: 2.5, pickupRadius: 60 },
} as const;

export const PANIC = {
  bands: { uneasy: 30, panicked: 60, riot: 85 },
  quietSeconds: 8,
  /** Panic always eases a little; much faster once nothing has happened for quietSeconds. */
  baseDecayPerSec: 0.08,
  decayPerSec: 0.25,
  calmPerCommunity: 0.05,
  maxCommunityCalm: 0.3,
  evacuateOrder: 8,
  evacuatePerHome: 0.04,
  shelterOrder: 2,
  stayOrderRelief: 2,
  stayOrderCooldown: 60,
  bite: 0.1,
  sighting: 0.01,
  homeBreached: 1,
  squadOverrun: 3,
  shelterOverrun: 8,
  breach: 2,
  starving: 6,
  starvingPerSec: 0.5,
  /** Per home, per second, at the top of the band: chance a resident leaves on their own. */
  selfShelterRate: 0.01,
  selfEvacuateRate: 0.03,
  screeningMissWhenPanicked: 0.3,
  riotProduction: 0.5,
  headlineGap: 20,
} as const;

export const CHECKPOINT = { maxEdgeCells: 8, detectIncubating: 0.6, refundShare: 0.5 } as const;

export const CAMPAIGN = {
  /** The reported attack: zombies visible at the first site when the run opens. */
  visibleZombies: 2,
  /** Residents near the first site already carrying the infection, unseen until they turn. */
  hiddenCarriers: 5,
  /**
   * Share of the whole population already carrying the infection when the run begins, scattered
   * across the city with long incubations (turning from day 3 to day 7). They surface as outbreaks
   * through the week, so a settlement that takes people in unscreened takes a risk.
   */
  dormantShare: 0.005,
  /** The dead already walking the city when the run begins, scattered away from the settlement. */
  wanderers: 25,
  wandererClearance: 250,
  dormantIncubation: [1440, 5040] as [number, number],
  carrierRadius: 120,
  carrierIncubation: [20, 70],
  /** Each nightfall, this many nests (plus one per day) break out somewhere in the fog. */
  nestsPerNight: 1,
  nestZombies: 6,
  /** One more nest every this many nights. */
  nestEveryNights: 2,
  /** Extra zombies per nest for each day that has passed. */
  nestGrowth: 2,
  /** Hidden carriers seeded in homes around each nest. */
  nestCarriers: 3,
  minNestDistanceFromHq: 250,
  minSiteEdgeMetres: 60,
} as const;

/** The cure route: research at a secured hospital, held back by samples, then a city-wide release. */
export const CURE = {
  /** Seconds of fully staffed research from nothing to a finished cure (two days). */
  researchSeconds: 1440,
  /** Research can't get ahead of the samples: each one is worth this share of the work. */
  samplesNeeded: 12,
  /** At this share of the work, a vaccine for area use is ready. */
  vaccineAt: 0.5,
  releaseCost: { medicine: 40 } as Cost,
} as const;

/** Scheduled set pieces (hours are clock times on their day). */
export const SETPIECES = {
  /** Survivors arrive at the cordon, a few of them already infected. */
  convoy: { announceHour: 7, arriveHour: 12, people: 30, carrierShare: 0.1, incubation: [60, 150] as [number, number], spreadM: 12 },
  /** A horde announced at dawn that arrives at dusk; in endless, one every dusk, growing. */
  horde: { announceHour: 7, arriveHour: 19, size: 60, growth: 20, spreadM: 25 },
} as const;

/** The week's set pieces, by day (1 is the first): a rhythm of tests building to the last night. */
export const SETPIECE_SCHEDULE: { kind: 'convoy' | 'horde'; day: number; size: number }[] = [
  { kind: 'convoy', day: 2, size: 30 },
  { kind: 'horde', day: 3, size: 35 },
  { kind: 'convoy', day: 4, size: 40 },
  { kind: 'horde', day: 5, size: 60 },
  { kind: 'convoy', day: 6, size: 40 },
  { kind: 'horde', day: 7, size: 100 },
];

/** Private cars on the roads when the day begins: life going on, until fear sends it home. */
export const TRAFFIC = {
  /** Cars per km² of city. */
  perKm2: 10,
  max: 24,
  speed: 7,
  paints: 6,
  /** A driver who sees a zombie this close leaves the city. */
  fleeRadius: 18,
  leaveAbovePanic: 35,
  /** Chance at each stop of heading home anyway. */
  leaveChance: 0.15,
} as const;


/** People in shelters taking on duties: scavenging and protecting. */
export const DUTIES = {
  /** At most this share of a shelter's people can be spared. */
  spareShare: 0.3,
  /** On auto, this share of those spare hands is used. */
  autoShare: 0.5,
  /** On auto, scavenge when food would run out within this many seconds (about 4 hours of game time). */
  autoScavengeBelowS: 120,
  threatRadius: 50,
  threatMemoryS: 30,
  tripSeconds: [45, 90] as [number, number],
  searchRadius: 140,
  /** Chance per zombie nearby that a scavenger doesn't come back, up to maxLoss. */
  lossPerZombie: 0.01,
  maxLoss: 0.4,
  /** Of those caught out, this share more come home bitten. */
  bittenShare: 0.5,
  bittenIncubation: [40, 120] as [number, number],
  /** What each returning scavenger brings, as a range. */
  loot: { rations: [3, 9], materials: [0, 4], medicine: [0, 0.6], ammo: [0, 1], fuel: [0, 1.5] },
  shieldPerProtector: 0.04,
  maxShield: 0.5,
  protectorsPerGuard: 4,
} as const;

/** Clearing a building: a squad goes in and searches it before it counts as secured. */
export const CLEAR = {
  baseSeconds: 20,
  /** More per place of capacity: a superstore takes far longer than a corner shop. */
  perPlace: 0.1,
  /** Chance per second of finding each hidden carrier inside. */
  findPerSec: 0.08,
  /** Close enough to the door to go in. */
  doorReach: 6,
  /** An overrun building comes back with this share of its strength. */
  reclaimHp: 0.5,
} as const;

/** What the survivors start with: one building, a few dozen people, a squad and a crew. */
export const SETTLEMENT = { people: 30, squads: 1, crews: 1, walls: 1, guards: 1 } as const;

/** Recruiting survivors: a unit must be this close to talk to them. */
export const RECRUIT = { contactRadius: 60 } as const;

/** The radio mast and rescue (see radio.ts). */
export const RADIO = {
  /** The mast is a building at least this far from the first settlement. */
  minDistance: 400,
  repairCost: { materials: 220 } as Cost,
  powerCost: { fuel: 80 } as Cost,
  /** Contact to the rescue flight landing: two days. */
  rescueAfter: 1440,
  /** Rare supply drops while in contact: every eight hours of game time. */
  dropEvery: 240,
  dropDistance: 40,
  drop: { materials: 120, rations: 150, ammo: 80, medicine: 20, fuel: 40 } as Cost,
  /** The broadcast draws the dead: a call every so often, sounding for a while. */
  lureEvery: 150,
  lureSeconds: 25,
} as const;

/** Reclaim: hold this share of the district's public buildings, with this much of it explored. */
export const RECLAIM = { buildingShare: 0.4, exploredShare: 0.6 } as const;

export const CLOCK = {
  /** In-game minutes per simulated second. */
  minutesPerSecond: 2,
  startMinute: 6 * 60,
  duskStart: 19 * 60,
  nightStart: 21 * 60,
  dawnStart: 5 * 60,
  dayStart: 6 * 60,
  nightfall: 21 * 60,
  review: 6 * 60,
} as const;

export const NIGHT = {
  zombieSpeed: 0.35,
  zombieAttack: 0.3,
  zombieSense: 0.2,
  visionLoss: 0.55,
  squadAccuracy: 0.15,
  civilianSlow: 0.15,
  civilianDayBoost: 0.1,
  panicGain: 0.3,
} as const;

export const VISION = {
  refreshSeconds: 0.5,
  hq: 60,
  squad: 45,
  shelter: 30,
  floodlit: 50,
  checkpoint: 30,
  civilian: 10,
  crew: 16,
  /** Neighbourhood watch: what an occupied home sees of its street. */
  watch: 9,
  /** Units hear a zombie this close, even behind them, and turn to face it. */
  hearing: 25,
  /** How long a unit keeps facing a threat before going back to scanning. */
  alertSeconds: 3,
  /** Finds are only spotted by scouts: squads, home, drones and intel. */
  scoutRadius: 45,
  radiosBonus: 0.3,
  lastSeenSeconds: 15,
  /**
   * Squads and patrol cars see further in a cone where they're looking, and only a little all
   * round. Range and the close radius are multiples of their plain vision radius.
   */
  cone: { range: 1.6, halfAngle: (55 * Math.PI) / 180, near: 0.45, scanSpeed: 0.3, scanSwing: 1.1 },
} as const;

export const VIRUS = {
  runnerShare: 0.35,
  runnerSpeed: 1.5,
  packSize: 8,
  lureRefreshSeconds: 3,
  /** Extra path cost per watched cell for stalkers, so they slip round through the dark. */
  stalkerVisibleCost: 120,
  bruteHp: 2,
  longIncubation: 1.6,
} as const;

export const EXPLORE = {
  findsPerKm2: 12.5,
  shares: { cache: 0.5, survivors: 0.2, intel: 0.12, vehicle: 0.08, equipment: 0.1 },
  cacheBase: 40,
  /** Caches far from HQ are richer: up to this multiple at the far corner. */
  cacheDistanceBonus: 2.5,
  survivors: [4, 14],
  /** Survivor groups far out are bigger: up to this multiple at the far corner. */
  survivorDistanceBonus: 2,
  /** What an abandoned vehicle find turns out to be, picked evenly. */
  vehicles: ['car', 'car', 'van', 'lorry', 'bus'] as const,
  collectRadius: 10,
  intelRevealSeconds: 45,
  intelRevealRadius: 90,
  /** Where blueprints are hidden, by how far along the tree they are: shares of the way to the far corner. */
  blueprintBands: [
    [0.1, 0.45],
    [0.3, 0.75],
    [0.5, 1],
  ] as [number, number][],
} as const;

/** Hardened squads (none recruitable yet): tougher and better shots than any regular role. */
export const ELITE = { hp: 14, accuracy: 0.2 } as const;

/**
 * Landmarks besides the radio mast: buildings with something special inside, chosen at the start
 * and paid out once, the first time each is cleared.
 */
export const LANDMARKS = {
  armoury: { kinds: ['police', 'fire'], minDistance: 220, store: { ammo: 300, materials: 60 } as Cost, unlock: 'sniper' },
  depot: { kinds: ['fuel', 'hardware', 'supermarket'], minDistance: 180, store: { fuel: 250 } as Cost, vehicles: ['lorry', 'car'] },
} as const;

export const SCORE = { perPerson: 10, perSettlement: 300, perDay: 200 } as const;

export const ALERTS = {
  outbreakSeconds: 25,
  shelterSeconds: 3,
  homeSeconds: 3,
  bashSeconds: 2,
  squadSeconds: 3,
  hordeDistance: 80,
  hordeCount: 6,
  clusterBucket: 30,
} as const;
