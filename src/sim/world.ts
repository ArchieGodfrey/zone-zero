import type { TrafficCar } from './traffic.ts';
import type { UnlockId } from './unlocks.ts';
import type { Grid } from '../map/grid.ts';
import type { MapData, PoiKind, Pt } from '../map/types.ts';
import { CAMPAIGN, CIVILIAN, DEFENCE, STARTING_STOCK, VIRUS, ZOMBIE, type StructureKind, type VehicleKind } from './config.ts';
import { EventLog, type EventKind, type Severity } from './events.ts';
import { FlowField } from './flowfield.ts';
import type { ObjectiveId } from './objectives.ts';
import type { Branch, MutationId } from './virus.ts';
import type { PanicBand, PanicSource } from './panic.ts';
import { PlaceIndex } from './places.ts';
import { Rng } from './rng.ts';
import { SpatialHash } from './spatial.ts';
import { RESOURCES, emptyStock, type Cost, type Directive, type Intent, type Resource, type Stock } from './types.ts';

export interface Point {
  x: number;
  y: number;
}

export interface Body extends Point {
  id: number;
  /** Per-agent offset from cell centres so crowds spread across a street instead of single-filing. */
  jx: number;
  jy: number;
  heading: number;
  /** Last tick's velocity in m/s, for drawing direction and walk cycles. */
  vx: number;
  vy: number;
  dead: boolean;
}

export interface Zombie extends Body {
  speed: number;
  cooldown: number;
  hp: number;
  /** Stalkers: unseen and untargetable unless something that can detect them is close. */
  camo?: boolean;
  /** An abomination: big, slow and tough, and bursts into runners when it dies. */
  boss?: boolean;
  /** A wave's route to follow, cell by cell, until something closer draws it off. */
  march?: number[];
  marchAt?: number;
  /** Reached the end of its route (or has none): it hunts from here on. */
  marchDone?: boolean;
  /** When it last got further along its route, to unstick it from a tree or a corner. */
  marchSince?: number;
  /** In view of an observer this tick; only visible zombies are drawn, counted and alerted on. */
  visible: boolean;
  /** Sighted at least once, which counts as evidence toward authority. */
  seen: boolean;
}

export interface Civilian extends Body {
  speed: number;
  intent: Intent;
  /** Shelter id this person was sent to, or -1 for the nearest open one. */
  targetShelter: number;
  /** Seconds until turning; -1 when healthy. */
  incubation: number;
  /** Counts down an idle stroll or a flight from a zombie. */
  timer: number;
  /** Vaccinated: bites don't infect. */
  immune?: boolean;
}

export type SquadMode = 'hold' | 'hunt' | 'move' | 'return' | 'supply';

export type Mission =
  | { kind: 'defend' }
  /** Walking to a building to clear it, then searching it from inside (see clearing.ts). */
  | { kind: 'clear'; shelterId: number }
  | {
      kind: 'supply';
      shelterId: number;
      phase: 'outbound' | 'loading' | 'inbound';
      timer: number;
      cargo: number;
      resource: Resource | null;
    };

export interface Squad extends Point {
  /** Until when it keeps facing a threat it turned to (see vision.ts). */
  alertUntil?: number;
  id: number;
  postX: number;
  postY: number;
  hp: number;
  magazine: number;
  cooldown: number;
  path: number[] | null;
  pathIndex: number;
  /** The way it went to its post by day, x/y pairs: the renderer replays it, the sim ignores it. */
  trail?: number[];
  /** True while carrying out a player move order, which takes priority over hunting. */
  ordered: boolean;
  mode: SquadMode;
  mission: Mission;
  heading: number;
  vx: number;
  vy: number;
  lastHitAt: number;
  dead: boolean;
  /** National Guard: tougher, better shots, bring their own ammo, and leave at leavesAt. */
  elite: boolean;
  leavesAt: number;
  /** Hunt around the post, or hold it and only shoot what comes in range. */
  stance: Stance;
  /** What kind of unit: shapes its weapons, toughness and any special job. */
  role: SquadRole;
  /** A patrol route it walks in a loop, holding each stop in turn; null when on a fixed post. */
  route: Point[] | null;
  /** Posts queued with Shift: once settled at one, it moves on to the next. */
  queue: Point[];
  /** Spare ammo beyond the magazine. */
  pack: number;
  /** Inside a building, clearing it: out of sight and out of reach. */
  inside: boolean;
  /** How far from its post it hunts: the patrol circle. */
  patrolRadius: number;
  /** Escorting this civilian's group, or -1. */
  escort: number;
  /** Heading for unexplored ground, one stretch after another. */
  scouting: boolean;
  escortTimer: number;
  routeIndex: number;
  /** Which way a hunting squad circles while strafing: 1 or -1. */
  strafeSide: number;
  /** Retreat to the nearest base to recover when badly hurt. */
  fallBack: boolean;
  /** The post to go back to once recovered, while falling back. */
  returnTo: Point | null;
}

export interface AreaOrder extends Point {
  id: number;
  /** The circle it was given over, so it can be picked again. */
  area: Pt[];
  directive: Directive;
  /** Shelter everyone was sent to, or -1. */
  target: number;
  t: number;
}

export type Stance = 'hunt' | 'hold';
export type SquadRole = 'regular' | 'militia' | 'sniper' | 'k9';
export type Arrival = 'patrol' | 'hold';

/** Standing orders the player can change on units, so they react without micromanagement. */
export interface Behaviour {
  stance?: Stance;
  fallBack?: boolean;
  /** Patrol cars: stop to fight what they meet on the way (false: only once they arrive). */
  engage?: boolean;
  arrival?: Arrival;
}

export interface Shelter extends Point {
  /** Index into World.shelters, also stored in World.doorOf. */
  id: number;
  kind: PoiKind;
  name: string;
  pts: Pt[];
  levels: number;
  doors: number[];
  capacity: number;
  occupants: number;
  /** Incubation timers of infected people sheltering unnoticed. */
  incubating: number[];
  hp: number;
  walls: number;
  guards: number;
  screening: boolean;
  treatment: boolean;
  floodlights: boolean;
  /** Seen at least once; police stations deploy their squad when first seen. */
  discovered: boolean;
  overrun: boolean;
  active: boolean;
  accepting: boolean;
  lastAttackedAt: number;
  guardCooldown: number;
  /** Production waiting to be collected by a supply run. */
  stock: number;
  /** Fractional people leaving while food is out. */
  starvingCarry: number;
  /** Fire crews repair in whole hit points; this accumulates the fraction. */
  crewTimer: number;
  /** When the building's siren can sound again. */
  sirenReadyAt: number;
  /** Seconds of clearing done so far; at clearSeconds it is secured and unlocks what it can teach. */
  securedFor: number;
  /** What the building holds (the command post's is World.stock). */
  store: Stock;
  /** Out of food: people start leaving. */
  hungry: boolean;
  /** Duties for the people sheltering: auto lets the building decide. */
  duties: { auto: boolean; scavenge: number; protect: number };
  /** Scavengers out now and when they're due back. */
  scavenging: { out: number; back: number };
  /** People posted on the doors right now. */
  protectors: number;
  secured: boolean;
  /** A facility with something special inside, paid out the first time it is secured. */
  landmark?: Landmark;
  landmarkClaimed?: boolean;
}

export interface Home extends Point {
  /** Index into World.homes, also stored in World.homeDoorOf. */
  id: number;
  cell: number;
  pts: Pt[];
  levels: number;
  doors: number[];
  residents: number;
  incubating: number[];
  hp: number;
  maxHp: number;
  breached: boolean;
  active: boolean;
  lastAttackedAt: number;
  /** Locked down: nobody leaves, and if a carrier turns inside, the house is lost but nothing escapes. */
  sealed?: boolean;
  /** Vaccinated: residents can't be infected. */
  immune?: boolean;
  /** A carrier inside has been detected (thermal cameras, K9 teams). */
  suspected?: boolean;
  /** Demolished for a firebreak. */
  demolished?: boolean;
  releaseTimer: number;
  targetShelter: number;
}

export type FindKind = 'cache' | 'survivors' | 'intel' | 'equipment' | 'vehicle';
export type EquipmentId = 'floodlights' | 'radios' | 'vehicles' | 'nightvision' | 'thermal' | 'flares' | 'generators';

export interface Find extends Point {
  id: number;
  kind: FindKind;
  /** Where a squad has to stand to collect it. */
  cell: number;
  homeId: number;
  cache: Cost;
  survivors: number;
  equipment: EquipmentId | null;
  /** An abandoned vehicle: collecting it gets it running. */
  vehicle?: VehicleKind;
  discovered: boolean;
  collected: boolean;
}

export interface Reveal extends Point {
  radius: number;
  until: number;
}

export interface Strike extends Point {
  at: number;
}

/** A neighbouring council: it asks for help, and repays it with favour. */
export interface Council {
  id: number;
  name: string;
  side: 'north' | 'east' | 'south' | 'west';
  favour: number;
  request: CouncilRequest | null;
  met: number;
}

export type CouncilRequest =
  | { kind: 'supplies'; amount: number; deadline: number }
  | { kind: 'wards'; count: number; deadline: number }
  | { kind: 'contain'; count: number; since: number; deadline: number };

export interface Structure extends Point {
  id: number;
  kind: StructureKind;
  cell: number;
  hp: number;
  cooldown: number;
  /** When a siren falls silent and is removed; Infinity for everything else. */
  until: number;
  lastAttackedAt: number;
  dead: boolean;
  /** A siren sounded from a building rather than built: the shelter id, or -1. */
  building: number;
  /** What it holds: a gun nest's ammo, a depot's stock. */
  store: Stock;
  /** Tiers bought on each of its three upgrade paths (defences only). */
  paths?: [number, number, number];
  /** Everything spent upgrading it, for the refund when it is sold. */
  spent: Cost;
  builtAt: number;
  /** Its upkeep went unpaid at dawn: it stands idle until paid. */
  idle?: boolean;
}

export type VehicleState = 'idle' | 'driving' | 'patrolling' | 'loading' | 'evacuating';

export interface Vehicle extends Point {
  /** Until when it keeps facing a threat it turned to (see vision.ts). */
  alertUntil?: number;
  id: number;
  kind: VehicleKind;
  hp: number;
  state: VehicleState;
  path: number[] | null;
  pathIndex: number;
  /** The way it went to its post by day, x/y pairs: the renderer replays it, the sim ignores it. */
  trail?: number[];
  /** Where a bus collects people; it keeps shuttling until nobody is left there. */
  /** Patrol cars: stop to fight on the way, or press on and fight only on arrival. */
  engage: boolean;
  /** Patrol cars: what to do once there. */
  arrival: Arrival;
  /** Helicopters: the shelter it is lifting people off, or -1. */
  liftFrom: number;
  /** A squad riding in a van; it is out of World.squads until it gets off. */
  cargo: Squad | null;
  /** Where the squad aboard gets off and takes up its post. */
  dropAt: Point | null;
  /** Id of the squad a van is driving over to collect, or -1. */
  collect: number;
  gunCooldown: number;
  /** Where a patrol car was sent; it keeps circling the streets around it. */
  post: Point | null;
  /** Seconds before a patrolling car sets off for its next stop. */
  pause: number;
  pickup: Point | null;
  passengers: number;
  /** Incubation timers of carriers on board, unknown to the driver. */
  carriers: number[];
  /** Fractional boarding progress while loading. */
  boardCarry: number;
  /** Out of fuel: stopped where it is until there is fuel again. */
  stranded: boolean;
  heading: number;
  vx: number;
  vy: number;
  lastHitAt: number;
  dead: boolean;
  /** Destinations queued with Shift, driven to in turn. */
  queue: Point[];
  fuel: number;
  ammo: number;
  /** A lorry's current delivery. */
  job: SupplyJob | null;
  escort: number;
  scouting: boolean;
  escortTimer: number;
  /** Patrol cars circle the streets within this of their post. */
  patrolRadius: number;
}

/** A lorry's trip: collect from one building, deliver to another. Refs are node refs (see supplies.ts). */
export interface SupplyJob {
  from: string;
  to: string;
  resource: Resource;
  amount: number;
  stage: 'collect' | 'deliver';
  /** Carried right now. */
  load: number;
  /** The standing route this trip serves, or -1. */
  route: number;
  /** Seconds left loading or unloading. */
  timer: number;
}

/** A authority supply route the player drew from one building to another. */
export interface SupplyRoute {
  id: number;
  from: string;
  to: string;
  resource: Resource;
  /** Keep the destination stocked to this level. */
  keep: number;
  /** A lorry kept on this route alone, or -1 to use whichever is free. */
  lorry: number;
  /** The road between them, recomputed when barricades change; null when there is none. */
  path: number[] | null;
  pathVersion: number;
}

export interface Shot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  hit: boolean;
  age: number;
}

export type Landmark = 'hospital' | 'armoury' | 'radio' | 'depot';

/** A district of the city: the unit of territory. */
export interface Ward extends Point {
  id: number;
  name: string;
  cells: number;
  status: 'unclaimed' | 'claimed' | 'developed';
  /** Explored: its fog lifted, by being your own district or by a party's report. */
  known: boolean;
  /** Fear from what has happened here, on top of the city's; compliance is what is left. */
  panic: number;
  neighbours: number[];
  fallenAt: number;
}

export interface Outbreak extends Point {
  t: number;
  place: string;
  /** How far around (x, y) it covers: small when seen, a search area when only reported. */
  radius: number;
  /** Seen happen, so pinned exactly; otherwise (x, y) is only roughly where it is. */
  precise: boolean;
  contained: boolean;
  /** When the site last had no zombies near it. */
  quietSince: number;
  /** Where it really is; a report's (x, y) closes in on this as tips come in. */
  trueX: number;
  trueY: number;
}

export interface Bash extends Point {
  t: number;
}

export type Status = 'preparing' | 'running' | 'won' | 'lost';
export type WinRoute = 'eradicate' | 'cure';
export type SetPieceKind = 'convoy' | 'horde';

/** A scheduled event, announced hours before it arrives at one side of the city. */
export interface Forecast extends Point {
  id: number;
  kind: SetPieceKind;
  side: 'north' | 'east' | 'south' | 'west';
  size: number;
  /** Minutes since the run began. */
  announceAt: number;
  arriveAt: number;
  announced: boolean;
  done: boolean;
  /** What the wave brings, named in its forecast: runners, stalkers, brutes, abominations. */
  traits?: string[];
  /** An outbreak in a building rather than a wave from the edge. */
  outbreak?: boolean;
}

/** Incidents that only reach you if someone of yours could have seen them. */
const FOG_SILENT: ReadonlySet<EventKind> = new Set<EventKind>(['outbreak', 'home-breached', 'shelter-attacked', 'shelter-overrun', 'shelter-outbreak', 'barricade-broken', 'squad-overrun', 'breach', 'starving']);

export const AUTHORITY_SOURCES = ['sightings', 'kills', 'quarantines', 'survivors', 'review', 'objectives', 'breaches', 'strikes', 'requests'] as const;
export type AuthoritySource = (typeof AUTHORITY_SOURCES)[number];
const emptyLedger = (): Record<AuthoritySource, number> =>
  Object.fromEntries(AUTHORITY_SOURCES.map((s) => [s, 0])) as Record<AuthoritySource, number>;

export interface Mods {
  barricadeHp: number;
  squadAccuracy: number;
  squadCost: number;
  carry: number;
  shelterHp: number;
  production: number;
  civSpeed: number;
  squadSpeed: number;
  vision: number;
  panicGain: number;
  fieldHospitals: boolean;
  research: number;
  structureCost: number;
  upkeep: number;
  orderCost: number;
  wardCalm: number;
  earlyWarning: boolean;
  virusIntel: boolean;
  samplesSaved: number;
}

const DEFAULT_MODS: Mods = {
  barricadeHp: 1,
  squadAccuracy: 0,
  squadCost: 1,
  carry: 1,
  shelterHp: 1,
  production: 1,
  civSpeed: 1,
  squadSpeed: 1,
  vision: 1,
  panicGain: 1,
  fieldHospitals: false,
  research: 1,
  structureCost: 1,
  upkeep: 1,
  orderCost: 1,
  wardCalm: 1,
  earlyWarning: false,
  virusIntel: false,
  samplesSaved: 0,
};

export interface DayStats {
  breaches: number;
  homesBreached: number;
  sheltersOverrun: number;
  evacuated: number;
  peakPanic: number;
  population: number;
}

export const emptyDayStats = (): DayStats => ({
  breaches: 0,
  homesBreached: 0,
  sheltersOverrun: 0,
  evacuated: 0,
  peakPanic: 0,
  population: 0,
});

export interface TargetField {
  field: FlowField;
  usedAt: number;
}

/** All mutable game state. Systems in sibling files read and update it each tick. */
export class World {
  readonly map: MapData;
  readonly grid: Grid;
  readonly rng: Rng;
  readonly events = new EventLog();
  readonly places: PlaceIndex;
  readonly mods: Mods = { ...DEFAULT_MODS };

  readonly zombieField: FlowField;
  readonly homeField: FlowField;
  readonly shelterField: FlowField;
  readonly exitField: FlowField;
  readonly huntField: FlowField;
  /** Leads zombies within earshot of an active siren to it. */
  readonly sirenField: FlowField;
  /** Where aimless zombies drift: occupied homes at night, pack gathering points, unwatched targets. */
  readonly lureField: FlowField;
  readonly targetFields = new Map<number, TargetField>();

  readonly zombieHash = new SpatialHash<Zombie>(6);
  readonly civHash = new SpatialHash<Civilian>(6);
  /** Shelter id for each cell that is a shelter entrance, else -1. */
  readonly doorOf: Int16Array;
  /** Home id for each cell that is a home entrance, else -1. */
  readonly homeDoorOf: Int32Array;
  /** Further homes for door cells shared by neighbouring buildings (the first is in homeDoorOf). */
  readonly sharedHomeDoors = new Map<number, number[]>();
  /** Checkpoint id for each cell a checkpoint covers, else -1. */
  /** Area directives painted by the player; see directiveCode. */
  readonly directiveGrid: Uint8Array;
  /** Scratch buffer: cells within sensing range of a zombie, rebuilt with each zombie field. */
  readonly senseMask: Uint8Array;
  /** 1 where something of ours can currently see. */
  readonly visible: Uint8Array;
  /** 1 where something of ours has ever seen. */
  readonly explored: Uint8Array;

  zombies: Zombie[] = [];
  civilians: Civilian[] = [];
  squads: Squad[] = [];
  shelters: Shelter[] = [];
  homes: Home[] = [];
  structures: Structure[] = [];
  vehicles: Vehicle[] = [];
  /** Bumped when structures or blueprints change, so the renderer redraws them. */
  structureVersion = 0;
  finds: Find[] = [];
  reveals: Reveal[] = [];
  strikes: Strike[] = [];
  readonly equipment = new Set<EquipmentId>();
  shots: Shot[] = [];
  outbreaks: Outbreak[] = [];
  /** Capabilities earned so far (see unlocks.ts). */
  readonly unlocks = new Set<string>();
  /** Authority ever earned (gains only), which Army tiers are measured against. */
  authorityEarned = 0;
  /** Earned before their day: handed over at the dawn their tier opens, with how they were earned. */
  pendingUnlocks = new Map<UnlockId, string>();
  forecasts: Forecast[] = [];
  routes: SupplyRoute[] = [];
  traffic: TrafficCar[] = [];
  /** Per building and resource ('ref:resource'): 0 off, 1 normal, 2 high. Missing means normal. */
  supplyPriority = new Map<string, 0 | 1 | 2>();
  supplyTimer = 0;
  dutyTimer = 0;
  setPiecesPlanned = false;
  /** Hospital research: progress 0–1 towards a vaccine. */
  vaccineResearch = 0;
  /** Samples from the infected (quarantined carriers, treated patients, zombies put down): research needs them. */
  samples = 0;
  /** Nightly curfew in force. */
  curfew = false;
  /** When each command ability can be used again, by id. */
  readonly cooldowns = new Map<string, number>();
  outbreakTimer = 0;
  progressTimer = 0;
  planTimer = 0;
  /** Cells on an evacuation corridor (1), which vehicles prefer. */
  bashes: Bash[] = [];
  exitCells: number[] = [];
  /** Where supply runs deliver: a door of the HQ building. */
  hq: Point = { x: 0, y: 0 };
  /** The building requisitioned as the command post. */
  hqBuilding: { kind: 'shelter' | 'home'; id: number } | null = null;
  /** Authority gained or lost, by where it came from, over the whole run and since the last dawn. */
  readonly ledger: Record<AuthoritySource, number> = emptyLedger();
  ledgerToday: Record<AuthoritySource, number> = emptyLedger();
  /** Hourly samples of your authority and each rival's, for the liaison chart. */

  t = 0;
  ticks = 0;
  /** Tick at which the current day's review happened (or the run began): where "restart day" rewinds to. */
  dayStartTick = 0;
  /** Zero-based day index; day N runs from 06:00 to 06:00. */
  stage = 0;
  /** 0 by day, 1 at full night; refreshed every tick. */
  dark = 0;
  nightfallsSeen = 0;
  /** Night runs in real time; the day is a paused planning phase that ends when the player is ready. */
  phase: 'day' | 'night' = 'night';
  /** Waves that have set off since dawn. */
  wavesTonight = 0;
  /** What the command post can still take from the dead reaching it; none left loses the run. */
  hqLives: number = CAMPAIGN.hqLives;
  /** The most people ever living in the districts you hold: losing three quarters of it loses the run. */
  peakPeople = 0;
  wards: Ward[] = [];
  /** Ward index per cell; -1 for water. Empty until the campaign starts. */
  wardOf: Int16Array | null = null;
  /** 1 for cells in known wards (and water): the only places anyone of yours can see. */
  knownCells: Uint8Array = new Uint8Array(0);
  /** Counters as night fell, so dawn can report what the night cost. */
  nightMark = { kills: 0, turned: 0, homesBreached: 0, sheltersOverrun: 0 };
  visionTimer = 0;
  lureTimer = 0;
  startPopulation = 0;
  authority = 0;
  councils: Council[] = [];
  /** Policies adopted in each tree, in order. */
  policies: Record<'martial' | 'health' | 'engineering' | 'comms', number> = { martial: 0, health: 0, engineering: 0, comms: 0 };
  readonly requestReadyAt: Record<string, number> = {};
  medicsUntil = -Infinity;
  eradicated = false;
  /** How the run was won, once it has been. */
  winRoute: WinRoute | null = null;
  /** Played on past a win: no further win checks, only losses. */
  endless = false;
  mutations: MutationId[] = [];
  /** The virus's evolution: points to spend at nightfall, and the branch it favours. */
  virus: { points: number; favourite: Branch } = { points: 0, favourite: 'aggression' };
  status: Status = 'preparing';
  readonly stock: Stock = { ...STARTING_STOCK };
  /** People stay in unless told otherwise, so the streets hold only those you move. */
  zoneDirective: Directive = 'stay';
  panic = 0;
  lastIncidentAt = -Infinity;
  lastStayOrderAt = -Infinity;
  lastHeadlineAt = -Infinity;
  panicBandSeen: PanicBand = 'calm';
  starving = false;

  briefing: string[] = [];
  objective: ObjectiveId | null = null;
  objectivesMet = 0;

  readonly stats = {
    evacuated: 0,
    quarantined: 0,
    breaches: 0,
    turned: 0,
    kills: 0,
    bitten: 0,
    cured: 0,
    homesBreached: 0,
    sheltersOverrun: 0,
    squadsLost: 0,
    peakPanic: 0,
    sighted: 0,
    findsCollected: 0,
    survivorsFound: 0,
    strikeCasualties: 0,
    wardsLost: 0,
    gathered: emptyStock(),
  };
  day: DayStats = emptyDayStats();

  fieldTimer = 0;
  routesDirty = true;
  sheltersDirty = false;
  homesDirty = false;
  sheltersBuiltAt = -Infinity;
  homesBuiltAt = -Infinity;
  barricadeVersion = 0;
  zoneVersion = 0;
  directiveVersion = 0;
  /** Area orders still in force, for labelling them on the map; the directive grid is the truth. */
  areaOrders: AreaOrder[] = [];
  /** Recent change in panic by cause (fading over about a minute), for the panic breakdown. */
  panicFlow: Partial<Record<PanicSource, number>> = {};
  checkpointVersion = 0;
  private nextId = 1;

  constructor(map: MapData, grid: Grid, seed: number) {
    this.map = map;
    this.grid = grid;
    this.rng = new Rng(seed);
    this.places = new PlaceIndex(map);
    this.zombieField = new FlowField(grid, 'bash');
    this.homeField = new FlowField(grid, 'block');
    this.shelterField = new FlowField(grid, 'block');
    this.exitField = new FlowField(grid, 'block');
    this.huntField = new FlowField(grid, 'ignore');
    this.sirenField = new FlowField(grid, 'bash');
    this.lureField = new FlowField(grid, 'bash');
    const cells = grid.w * grid.h;
    this.doorOf = new Int16Array(cells).fill(-1);
    this.homeDoorOf = new Int32Array(cells).fill(-1);
    this.directiveGrid = new Uint8Array(cells);
    this.senseMask = new Uint8Array(cells);
    this.visible = new Uint8Array(cells);
    this.explored = new Uint8Array(cells);
  }

  get canAct(): boolean {
    return this.status === 'running' || this.status === 'preparing';
  }

  newId(): number {
    return this.nextId++;
  }

  say(kind: EventKind, severity: Severity, text: string, at?: Point): void {
    // What happens in an unexplored district happens unseen: no alert, no report.
    if (at && FOG_SILENT.has(kind) && this.knownCells.length > 0 && !this.knownCells[this.grid.cellAt(at.x, at.y)]) return;
    this.events.emit(this.t, kind, severity, text, at);
  }

  /**
   * The stores a district can spend, for orders placed at `at` (the command post's district if
   * none): set up with the wards, so a district pays from its own buildings.
   */
  storesFor: (at?: Point) => Stock[] = () => [this.stock];

  /** What a district has in all: the sum of its stores. */
  poolAt(at?: Point): Stock {
    const total = emptyStock();
    for (const s of this.storesFor(at)) for (const r of RESOURCES) total[r] += s[r];
    return total;
  }

  canAfford(cost: Cost, at?: Point): boolean {
    const pool = this.poolAt(at);
    return RESOURCES.every((r) => pool[r] >= (cost[r] ?? 0));
  }

  /** Pays the cost from the district at `at` if the player can act and it can afford it, else explains why not. */
  spend(cost: Cost, what: string, at?: Point): boolean {
    if (!this.canAct) return false;
    const stores = this.storesFor(at);
    if (stores.length === 0) {
      this.say('info', 'warn', `Nothing to pay for ${what} with here: that district isn't yours`);
      return false;
    }
    if (!this.canAfford(cost, at)) {
      const pool = this.poolAt(at);
      const short = RESOURCES.filter((r) => pool[r] < (cost[r] ?? 0));
      this.say('info', 'warn', `Not enough ${short.join(' and ')} for ${what}`);
      return false;
    }
    for (const r of RESOURCES) {
      let owed = cost[r] ?? 0;
      for (const s of stores) {
        if (owed <= 0) break;
        const take = Math.min(owed, s[r]);
        s[r] -= take;
        owed -= take;
      }
    }
    return true;
  }

  gain(cost: Cost): void {
    for (const r of RESOURCES) this.stock[r] += cost[r] ?? 0;
  }

  /** Every change to authority goes through here, so the liaison can show where it came from. */
  gainAuthority(amount: number, source: AuthoritySource): void {
    // Penalties can take it to nothing, never into debt: a government with no authority left can still act.
    this.authority = Math.max(0, this.authority + amount);
    if (amount > 0) this.authorityEarned += amount;
    this.ledger[source] += amount;
    this.ledgerToday[source] += amount;
  }

  startLedgerDay(): void {
    this.ledgerToday = emptyLedger();
  }

  barricadesChanged(): void {
    this.barricadeVersion++;
    this.routesDirty = true;
    this.fieldTimer = 0;
  }

  spawnZombie(x: number, y: number): Zombie {
    const runner = this.mutations.includes('runners') && this.rng.next() < VIRUS.runnerShare;
    const z: Zombie = {
      ...this.body(x, y),
      speed: this.rng.range(...ZOMBIE.speed) * (runner ? VIRUS.runnerSpeed : 1),
      cooldown: 0,
      hp: this.mutations.includes('brutes') ? VIRUS.bruteHp : 1,
      camo: this.mutations.includes('stalkers') && this.rng.next() < DEFENCE.camoShare,
      visible: false,
      seen: false,
    };
    this.zombies.push(z);
    return z;
  }

  spawnCivilian(x: number, y: number, intent: Intent, targetShelter = -1): Civilian {
    const c: Civilian = {
      ...this.body(x, y),
      speed: this.rng.range(...CIVILIAN.run) * this.mods.civSpeed,
      intent,
      targetShelter,
      incubation: -1,
      timer: intent === 'idle' ? this.rng.range(...CIVILIAN.idleSeconds) : intent === 'flee' ? CIVILIAN.fleeSeconds : 0,
    };
    this.civilians.push(c);
    return c;
  }

  /** A random spot inside a cell, so agents spawned together don't stack. */
  pointIn(cell: number): Point {
    return {
      x: this.grid.centreX(cell) + this.rng.range(-1.2, 1.2),
      y: this.grid.centreY(cell) + this.rng.range(-1.2, 1.2),
    };
  }

  private body(x: number, y: number): Body {
    return {
      id: this.newId(),
      x,
      y,
      jx: this.rng.range(-1.2, 1.2),
      jy: this.rng.range(-1.2, 1.2),
      heading: this.rng.next() * Math.PI * 2,
      vx: 0,
      vy: 0,
      dead: false,
    };
  }
}
