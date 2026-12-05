/** Every gameplay tunable lives here; DESIGN.md explains the intent behind the numbers. */
import type { PoiKind } from '../map/types.ts';
import type { Cost, Resource, Stock } from './types.ts';

export const TICK = 1 / 20;
export const DEMOLISH_RADIUS = 4.5;
export const SHOT_TTL = 0.12;
/** Shared per-tick budget, in expanded cells, for rebuilding pathfinding maps. */
export const FIELD_BUDGET_PER_TICK = 60_000;

/** The command post's own store at the start; the rest of what a district has is in its buildings. */
export const STARTING_STOCK: Stock = { supplies: 150, ammo: 120, medicine: 5 };

export const COST = {
  barricade: { supplies: 3 },
  checkpoint: { supplies: 60 },
  squad: { supplies: 80, ammo: 40 },
} satisfies Record<string, Cost>;

export const BARRICADE = { hp: 30, bashCost: 600, weakBelow: 10 } as const;

export const ZOMBIE = {
  speed: [1.1, 1.9],
  senseCost: 1100,
  fieldInterval: 0.5,
  biteRange: 1.2,
  lungeRange: 5,
  attackCooldown: 1,
  /** Head start subtracted from a zombie's reach toward occupied homes: people indoors keep quiet, so only the dead close by find them. */
  homeStealthCost: 950,
  shelterNoiseCost: 150,
  /** Aimless zombies this close to the cordon turn back inward, so breaches come from pursuit. */
  wanderEdgeMetres: 40,
  /** …unless the outbreak has grown this large, when the horde pushes through the cordon. */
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
  streetShare: 0.2,
  maxStreetOnSpawn: 900,
  idleSeconds: [5, 25],
  fleeSeconds: 4,
  fleeLookRadius: 30,
} as const;

export const HOME = {
  /** Front doors per home; zombies break in and residents come and go only there. */
  doors: 1,
  baseHp: 16,
  hpPerLevel: 7,
  maxHp: 70,
  releaseInterval: 0.6,
  /** On an ordinary day, each resident sets out on an errand at this rate (per second), less by night. */
  errandPerSec: 0.00015,
  /** How long an errand keeps someone at the shop before they head home. */
  errandStay: [4, 14] as [number, number],
  /** Homes this far beyond a running outbreak's edge keep their people in. */
  errandOutbreakClearance: 200,
  breachZombieShare: 0.25,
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
  baseHp: 80,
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
  wallsCost: [{ supplies: 60 }, { supplies: 120 }, { supplies: 200 }] as Cost[],
  guardsCost: [
    { supplies: 60, ammo: 30 },
    { supplies: 100, ammo: 30 },
    { supplies: 160, ammo: 30 },
  ] as Cost[],
  screeningCost: { supplies: 50 } as Cost,
  dispensaryCost: { supplies: 60, medicine: 5 } as Cost,
  floodlightsCost: { supplies: 50 } as Cost,
  repairPerHp: 0.5,
  reclaimShare: 0.75,
} as const;

/**
 * What each kind of building starts with, per place of capacity (one person it can shelter).
 * Nothing is produced: stores only run down, so what matters is moving them to where they're needed.
 */
export const STORES: Partial<Record<PoiKind, Partial<Record<Resource, number>>>> = {
  // A district's stores are its buildings', so these set how rich each district is to hold.
  supermarket: { supplies: 0.6 },
  school: { supplies: 0.25 },
  community: { supplies: 0.15 },
  hardware: { supplies: 1.4 },
  fire: { supplies: 0.6 },
  police: { ammo: 0.8 },
  pharmacy: { medicine: 0.4 },
  hospital: { medicine: 0.5 },
  fuel: { supplies: 2.2 },
};

/** Every shelter keeps a small larder, per place of capacity, on top of its kind's stores. */
export const LARDER_RATIONS = 0.25;

/** Moving supplies between buildings. */
export const SUPPLY = {
  /** A shelter wants food for this many seconds of its current headcount (half a day). */
  rationHorizon: 360,
  /** What the command post keeps on hand for orders before taking in more. */
  hq: { supplies: 570, ammo: 150, medicine: 40 } as Stock,
  depot: { supplies: 90, ammo: 80, medicine: 10 } as Stock,
  /** Stocked structures want what they use. */
  structure: { gunNest: { ammo: 60 }, fieldHospital: { medicine: 20 }, foodPoint: { supplies: 60 } } as Partial<Record<StructureKind, Partial<Stock>>>,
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
  supermarket: { resource: 'supplies', perSec: 0.9 },
  school: { resource: 'supplies', perSec: 0.15 },
  hardware: { resource: 'supplies', perSec: 1.0 },
  fire: { resource: 'supplies', perSec: 0.2 },
  police: { resource: 'ammo', perSec: 0.5 },
  pharmacy: { resource: 'medicine', perSec: 0.15 },
  hospital: { resource: 'medicine', perSec: 0.08 },
  fuel: { resource: 'supplies', perSec: 0.5 },
};

/** Kinds that produce without anyone sheltering there (fuel pumps run themselves), as a share of full output. */
export const UNSTAFFED_OUTPUT: Partial<Record<PoiKind, number>> = { fuel: 0.6 };

/** Work crews: engineers who walk out from HQ or a depot to build what you order. */
export const CREW = {
  starting: 2,
  cost: { supplies: 40 } as Cost,
  hp: 4,
  speed: 3.2,
  /** Seconds of work per barricade cell. */
  barricadeWork: 1.2,
} as const;

export type StructureKind = 'watchtower' | 'gunNest' | 'siren' | 'depot' | 'testingTent' | 'fieldHospital' | 'foodPoint' | 'generator' | 'noiseTrap' | 'requisition';

export const STRUCTURES: Record<StructureKind, { cost: Cost; work: number; hp: number }> = {
  watchtower: { cost: { supplies: 50 }, work: 14, hp: 20 },
  gunNest: { cost: { supplies: 60, ammo: 20 }, work: 12, hp: 16 },
  siren: { cost: { supplies: 25 }, work: 5, hp: 6 },
  depot: { cost: { supplies: 80 }, work: 20, hp: 30 },
  testingTent: { cost: { supplies: 50, medicine: 5 }, work: 10, hp: 12 },
  fieldHospital: { cost: { supplies: 80, medicine: 10 }, work: 18, hp: 20 },
  foodPoint: { cost: { supplies: 70 }, work: 8, hp: 12 },
  requisition: { cost: { supplies: 90 }, work: 10, hp: 10 },
  generator: { cost: { supplies: 80 }, work: 10, hp: 14 },
  noiseTrap: { cost: { supplies: 20 }, work: 5, hp: 8 },
};

/** How each kind of squad differs from a regular one. */
export const SQUAD_ROLES = {
  regular: { hp: 8, range: 24, accuracy: 0, reload: 1, speed: 1, cost: null as Cost | null },
  militia: { hp: 5, range: 20, accuracy: -0.2, reload: 1.2, speed: 1, cost: { supplies: 40, ammo: 20 } as Cost },
  sniper: { hp: 5, range: 60, accuracy: 0.25, reload: 3, speed: 0.8, cost: { supplies: 90, ammo: 40 } as Cost },
  k9: { hp: 6, range: 18, accuracy: -0.1, reload: 1.2, speed: 1.15, cost: { supplies: 70, ammo: 20 } as Cost },
} as const;

/** K9 teams: how close they need to be to smell a carrier on the street or in a home. */
export const K9 = { streetRadius: 14, homeRadius: 22 } as const;

/** Command abilities: costs and cooldowns (seconds). */
export const ABILITY = {
  radio: { cost: {} as Cost, cooldown: 180, relief: 18 },
  fireworks: { cost: { supplies: 10 } as Cost, cooldown: 60, seconds: 20, panic: 4 },
  firebreak: { cost: { supplies: 30 } as Cost, cooldown: 0 },
  closeBridge: { cost: { supplies: 6 } as Cost, cooldown: 0, searchRadius: 40 },
  vaccinate: { cost: { medicine: 20 } as Cost, cooldown: 30, radius: 60 },
} as const;

/** What the support structures do, per second unless noted. */
export const SUPPORT = {
  testingTent: { radius: 12, detect: 0.8 },
  fieldHospital: { radius: 18, curesPerSec: 0.25 },
  foodPoint: { panicReliefPerSec: 0.08, rationsPerSec: 0.03 },
  /** Requisitions from the streets around it by day: income at the cost of a defence built instead. */
  /** Requisitions from the streets around it: paid at dawn, at the cost of a defence built instead. */
  requisition: { suppliesAtDawn: 120 },
  generator: { vision: 45 },
  noiseTrap: { every: 60, sounds: 10 },
} as const;
export const CHECKPOINT_WORK = 12;

export const WATCHTOWER = { vision: 70 } as const;

/** Defences: upgrades, upkeep, selling, and the wave traits they answer. */
export const DEFENCE = {
  floodlitVision: 40,
  signalRadius: 40,
  /** Supplies a structure costs at dawn to keep manned. */
  upkeep: { gunNest: 6, watchtower: 4, depot: 3, requisition: 0, siren: 0 } as Partial<Record<StructureKind, number>>,
  upkeepDefault: 2,
  fullRefundSeconds: 60,
  earlyRefund: 0.75,
  lateRefund: 0.5,
  /** Squads see stalkers only this close. */
  squadDetect: 10,
  /** Share of zombies born camouflaged once the virus has stalkers. */
  camoShare: 0.4,
  boss: { hp: 14, speed: 0.75, runners: 6, perWave: 40 },
} as const;
export const GUN_NEST = { range: 26, reload: 0.9, accuracy: 0.6 } as const;
/** Roughly how far a siren carries along streets, for the placement preview. */
export const SIREN_PREVIEW_M = 400;

/** A siren draws every zombie within earshot for its duration, then falls silent and is removed. */
export const SIREN = { seconds: 60, reachCost: 1600, recharge: 120 } as const;

export type VehicleKind = 'car' | 'van' | 'apc' | 'lorry';

/** Every vehicle carries its own fuel and refills at any building with fuel nearby. */
export const FUEL_TANK = 40;
/** Patrol cars carry their own ammo, topped up the same way. */
export const CAR_AMMO = 40;
/** Lorries start the run at the command post. */
export const STARTING_LORRIES = 2;

export const VEHICLES = {
  car: {
    cost: { supplies: 60 } as Cost,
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
  van: { cost: { supplies: 85 } as Cost, speed: 8, hp: 12, vision: 30, fuelPerSec: 0.04, boardRange: 10 },
  /** Armoured carrier: a van that can take a beating and run zombies down. */
  apc: { cost: { supplies: 190 } as Cost, speed: 7, hp: 24, vision: 35, fuelPerSec: 0.06, ramDamage: 0.1 },
  /** Unarmed and slow, it moves supplies between buildings by itself (see supplies.ts). */
  lorry: { cost: { supplies: 90 } as Cost, speed: 7, hp: 8, vision: 20, fuelPerSec: 0.04, capacity: 60 },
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
  /** Eradicating every zombie and carrier wins early, from this day on. */
  eradicationFromDay: 4,
  breachesAllowed: 12,
  /** The run is lost if fewer than this share of the starting population is still safe. */
  fallenBelowShare: 0.25,
  /** The first outbreak: zombies that set out from its building for the command post on night 1. */
  visibleZombies: 8,
  /** Residents near the first site already carrying the infection, unseen until they turn. */
  hiddenCarriers: 5,
  /**
   * Share of the whole population already carrying the infection when the run begins, scattered
   * across the city with long incubations (turning from day 3 to day 7). They surface as outbreaks
   * through the week, and eradication means finding every one: screening, sheltering, sweeping.
   */
  dormantShare: 0.0025,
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
  dawnBonus: { supplies: 210, ammo: 80, medicine: 5 } as Cost,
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
/** Facilities: public buildings with something special inside, chosen at the start. */
export const FACILITIES = {
  hospital: { kinds: ['hospital'], minDistance: 0, store: { medicine: 60 } as Cost },
  armoury: { kinds: ['police', 'fire'], minDistance: 220, store: { ammo: 300, supplies: 60 } as Cost },
  radio: { kinds: ['community', 'school', 'fire'], minDistance: 200, store: {} as Cost },
  depot: { kinds: ['fuel', 'hardware', 'supermarket'], minDistance: 180, store: { supplies: 250 } as Cost, vehicles: ['lorry', 'car'] as const },
} as const;

/** Neighbouring councils: requests, favour, and the help favour buys. */
export const COUNCILS = {
  names: ['Northgate', 'Riverside', 'Old Market', 'Harbourside'],
  count: 3,
  deadlineDays: 1.5,
  supplies: 80,
  suppliesPerDay: 30,
  favourPerRequest: 20,
  favourLostOnLapse: 5,
  authorityPerRequest: 6,
  help: {
    convoy: { favour: 20, supplies: { supplies: 160, ammo: 60 } as Cost },
    squad: { favour: 30, seconds: 300 },
  },
} as const;

/** Policy trees: what each step costs, and the wards held that open it. */
export const POLICY = {
  costs: [20, 35, 55, 80],
  wardTiers: [1, 3, 6, 9],
  /** On maps with few wards, a tier never needs more than this share of them. */
  wardCapShare: 0.6,
  cureSamplesSaved: 4,
} as const;

/** Wards: the city's districts, claimed one by one. */
export const WARDS = {
  km2Each: 0.2,
  min: 6,
  max: 20,
  annexBase: 25,
  annexPerWard: 10,
  developCost: { supplies: 190 } as Cost,
  developedYield: 1.5,
  yieldBase: 20,
  yieldPerPerson: 0.25,
  authorityPerWard: 4,
  /** Located incidents raise fear this much more in their own ward than across the city. */
  localPanic: 2,
  cityShareOfLocal: 0.35,
  panicDecayPerSec: 0.08,
  fallHomeShare: 0.6,
} as const;

export const SETPIECES = {
  /** Survivors arrive at the cordon, a few of them already infected. */
  convoy: { announceHour: 6, arriveHour: 19, people: 30, carrierShare: 0.1, incubation: [60, 150] as [number, number], spreadM: 12 },
  /** The night's wave: forecast at dawn so the day can be spent getting ready; it comes at nightfall. */
  horde: { announceHour: 6, arriveHour: 21, size: 60, growth: 20, spreadM: 25 },
} as const;

/** The week's set pieces, by day (1 is the first): a rhythm of tests building to the last night. */
export const SETPIECE_SCHEDULE: { kind: 'convoy' | 'horde'; day: number; size: number }[] = [
  { kind: 'convoy', day: 2, size: 30 },
  { kind: 'convoy', day: 4, size: 40 },
  { kind: 'convoy', day: 6, size: 40 },
  // A wave every night after the first, which belongs to the first outbreak; nights 3, 5 and 7 are big.
  ...[12, 28, 20, 45, 32, 70].map((size, i) => ({ kind: 'horde' as const, day: i + 2, size })),
];

/** Nights with a wave this size or more are announced as big nights. */
export const BIG_WAVE = 28;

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

/** The police and civil defence already out when the response begins. */
export const STARTING_UNITS = { patrolCars: 2, squadVans: 1 } as const;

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
  loot: { supplies: [3, 14.5], medicine: [0, 0.6], ammo: [0, 1] },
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

export const CLOCK = {
  /** In-game minutes per simulated second. */
  minutesPerSecond: 2,
  startMinute: 6 * 60,
  /** The run opens at dusk on day 1: the first night is spent surviving the first outbreak. */
  openMinute: 18 * 60,
  /** Pressing Survive the night skips the day to here. */
  nightfallMinute: 18 * 60,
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
  /** Finds are only spotted by scouts: squads, the command post, drones and intel. */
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
  /** What each trait in a branch costs, in evolution points, first to last. */
  traitCosts: [40, 120, 240],
  /** Evolution points from each failure; containing an outbreak takes some back. */
  points: { bite: 1, turned: 1, homeBreached: 3, shelterOverrun: 10, contained: -20 },
  /** Research this far along names the virus's next trait. */
  intelAtResearch: 0.1,
  swarmSize: 1.3,
} as const;

/** Exploration parties into a neighbouring district: bigger ones cost more and come back more often. */
export const PARTIES = {
  small: { cost: { supplies: 40, ammo: 10 } as Cost, chance: 0.5, people: 4 },
  medium: { cost: { supplies: 80, ammo: 25 } as Cost, chance: 0.75, people: 8 },
  large: { cost: { supplies: 140, ammo: 45 } as Cost, chance: 0.9, people: 14 },
} as const;

export const EXPLORE = {
  findsPerKm2: 12.5,
  shares: { cache: 0.5, survivors: 0.2, intel: 0.12, vehicle: 0.08, equipment: 0.1 },
  cacheBase: 40,
  /** Caches far from HQ are richer: up to this multiple at the far corner. */
  cacheDistanceBonus: 2.5,
  survivors: [4, 14],
  /** What an abandoned vehicle find turns out to be, picked evenly. */
  vehicles: ['car', 'car', 'van', 'lorry'] as const,
  collectRadius: 10,
  intelRevealSeconds: 45,
  intelRevealRadius: 90,
} as const;

export const AUTHORITY = {
  sighting: 0.5,
  kill: 0.2,
  quarantined: 1,
  survivor: 1,
  breach: -5,
  strikeCivilian: -1,
  reviewSafeShare: 40,
  reviewPanicPer: 5,
  reviewObjective: 20,
  /** What the Minister's office hands you on day 1. */
  start: 40,
  /** Every order to the public (an area told to stay home, shelter or leave) spends this much. */
  orderCost: 3,
} as const;

export const ARMY = {
  drone: { cost: 20, cooldown: 60, radius: 220, seconds: 60 },
  airdrop: { cost: 35, cooldown: 120, supplies: { supplies: 200, ammo: 120, medicine: 10 } as Cost },
  medics: { cost: 45, cooldown: 180, medicine: 25, seconds: 180 },
  guard: { cost: 70, cooldown: 240, squads: 3, hp: 14, accuracy: 0.2, seconds: 240 },
  strike: { cost: 90, cooldown: 300, delay: 8, radius: 45, homeRadius: 30 },
} as const;

export const OBJECTIVE_REWARD: Cost = { supplies: 100, ammo: 50 };
export const SCORE = { perDay: 500, perObjective: 250, perBreach: 25 } as const;

export const ALERTS = {
  outbreakSeconds: 25,
  shelterSeconds: 3,
  homeSeconds: 3,
  bashSeconds: 2,
  squadSeconds: 3,
  edgeDistance: 60,
  clusterBucket: 30,
} as const;
