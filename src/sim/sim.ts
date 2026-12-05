import { closeBridge, fireworks, firebreak, radioBroadcast, sealHome, setCurfew, specialise, vaccinate, type AbilityId } from './abilities.ts';
import { addCorridor, addPlan, addSector, removeCorridor, removePlan, updatePlans } from './plans.ts';
import { isUnlocked, UNLOCKS, type UnlockId } from './unlocks.ts';
import { updateOutbreaks } from './outbreaks.ts';
import { addRoute, topUpUnits, updateSupplies } from './supplies.ts';
import { updateTraffic } from './traffic.ts';
import { updateDuties } from './duties.ts';
import { orderClear, updateClearing } from './clearing.ts';
import { clearMission, startEscort, startGather, startScout, updateMissions } from './missions.ts';
import type { Resource } from './types.ts';
import { updateProgress } from './progress.ts';
import { pointInPolygon } from '../map/geom.ts';
import { buildGrid, CELL, type Grid } from '../map/grid.ts';
import type { MapData, Pt } from '../map/types.ts';
import { request, type RequestId } from './army.ts';
import { updateArmy } from './army.ts';
import { canPlaceCheckpoint, removeCheckpointNear } from './checkpoints.ts';
import { isHealthy, updateCivilians } from './civilians.ts';
import { updateDarkness } from './clock.ts';
import { ABILITY, ALERTS, AUTHORITY, BARRICADE, CHECKPOINT, COST, CREW, DEMOLISH_RADIUS, SHOT_TTL, SQUAD, SQUAD_ROLES, TICK, VEHICLES, type StructureKind, type VehicleKind } from './config.ts';
import { addJob, baseFor, cancelJobsNear, createCrew, updateCrews } from './logistics.ts';
import { STRUCTURE_TEXT, updateStructures, structureCost } from './structures.ts';
import { board, createVehicle, orderCollect, orderVehicle, updateVehicles, VEHICLE_TEXT } from './vehicles.ts';
import { restoreArea, setAreaDirective, setZoneDirective, snapshotArea, type AreaSnapshot } from './directives.ts';
import { beginDay, checkOutcome, goEndless, releaseCure, startCampaign, updateCampaign } from './director.ts';
import { collectFinds } from './exploration.ts';
import { updateFields } from './fields.ts';
import { createHomes, updateHomes } from './homes.ts';
import { updatePanic } from './panic.ts';
import { annex, develop, inTerritory, updateWards } from './wards.ts';
import { holdsFacility } from './landmarks.ts';
import { callHelp, sendSupplies, updateCouncils, type HelpId } from './councils.ts';
import { adopt, type TreeId } from './policies.ts';
import { payUpkeep, refundOf, upgradeDefence, type PathIndex } from './defences.ts';

/** What an order to the public costs: half with the radio station on air. */
export const orderCost = (w: World) => Math.ceil(AUTHORITY.orderCost * w.mods.orderCost * (holdsFacility(w, 'radio') ? 0.5 : 1));
import { applyUpgrade, createShelters, KIND_TRAITS, updateShelters, type UpgradeId } from './shelters.ts';
import { createSquad, orderDefend, orderSupplyRun, updateSquads } from './squads.ts';
import { scaleCost, type Cost, type Directive } from './types.ts';
import { updateVision } from './vision.ts';
import { updateLure } from './virus.ts';
import { World, type SupplyRoute, type Behaviour, type Home, type PlanAction, type PlanTrigger, type Point, type Shelter, type Speciality, type Squad, type SquadRole, type Stance, type Vehicle, type Ward, type Structure, type Council } from './world.ts';

const BUILD_SNAP_CELLS = 2;
/** The smallest and largest patrol circle. */
export const PATROL_RADIUS = [30, 200] as const;
const VAN_AT_BASE_M = 25;
import { updateZombies } from './zombies.ts';

/**
 * Everything the player can do, as plain data. Recording these with the tick they happened on
 * is enough to replay a run exactly, because the simulation is deterministic.
 */
export type Action =
  | { kind: 'begin' }
  | { kind: 'barricade'; x0: number; y0: number; x1: number; y1: number; fortified?: boolean }
  | { kind: 'demolish'; x: number; y: number }
  | { kind: 'checkpoint'; x: number; y: number }
  | { kind: 'squad'; x: number; y: number; from?: string; role?: SquadRole }
  | { kind: 'build'; structure: StructureKind; x: number; y: number }
  | { kind: 'crew'; from?: string }
  | { kind: 'vehicle'; vehicle: VehicleKind; from?: string; near?: Point }
  | { kind: 'drive'; vehicles: number[]; x: number; y: number; append?: boolean }
  | { kind: 'collect'; vehicle: number; squad: number }
  | { kind: 'behaviour'; squads: number[]; vehicles: number[]; set: Behaviour }
  | { kind: 'defend'; squads: number[]; x: number; y: number; append?: boolean }
  | { kind: 'restore-area'; snapshot: AreaSnapshot }
  | { kind: 'supply'; squads: number[]; shelter: number }
  | { kind: 'disband'; squads: number[] }
  | { kind: 'zone-directive'; directive: Directive }
  | { kind: 'area-directive'; polygon: Pt[]; directive: Directive | null; target: number }
  | { kind: 'upgrade'; shelter: number; upgrade: UpgradeId }
  | { kind: 'policy'; tree: TreeId }
  | { kind: 'help'; council: number; help: HelpId }
  | { kind: 'send'; council: number }
  | { kind: 'annex'; ward: number }
  | { kind: 'upgrade-defence'; structure: number; path: PathIndex }
  | { kind: 'sell'; structure: number }
  | { kind: 'pay-upkeep'; structure: number }
  | { kind: 'develop'; ward: number }
  | { kind: 'army'; request: RequestId; x: number; y: number }
  | { kind: 'ability'; ability: AbilityId; x: number; y: number }
  | { kind: 'curfew'; on: boolean }
  | { kind: 'seal'; home: number }
  | { kind: 'specialise'; shelter: number; role: Speciality }
  | { kind: 'patrol'; squads: number[]; route: Point[] }
  | { kind: 'plan'; trigger: PlanTrigger; action: PlanAction; label: string }
  | { kind: 'unplan'; id: number }
  | { kind: 'sector'; polygon: Pt[]; stance: Stance }
  | { kind: 'sector-stance'; id: number; stance: Stance }
  | { kind: 'unsector'; id: number }
  | { kind: 'corridor'; points: Pt[] }
  | { kind: 'uncorridor'; id: number }
  | { kind: 'supply-priority'; ref: string; resource: Resource; priority: 0 | 1 | 2 }
  | { kind: 'route'; from: string; to: string; resource: Resource }
  | { kind: 'route-edit'; id: number; keep?: number; lorry?: number }
  | { kind: 'unroute'; id: number }
  | { kind: 'escort'; squads: number[]; vehicles: number[]; civilian: number }
  | { kind: 'gather'; squads: number[]; vehicles: number[] }
  | { kind: 'scout'; squads: number[]; vehicles: number[] }
  | { kind: 'duties'; shelter: number; auto: boolean; scavenge: number; protect: number }
  | { kind: 'clear'; squads: number[]; shelter: number }
  | { kind: 'patrol-area'; squads: number[]; vehicles: number[]; x: number; y: number; radius: number }
  | { kind: 'cure' }
  | { kind: 'endless' };

export interface LoggedAction {
  tick: number;
  action: Action;
}

/** The game's public surface: the UI reads `world` and changes it only through actions. */
export class Sim {
  readonly world: World;
  readonly log: LoggedAction[] = [];

  constructor(map: MapData, grid: Grid, seed: number) {
    this.world = new World(map, grid, seed);
    createShelters(this.world);
    createHomes(this.world);
    startCampaign(this.world);
  }

  /** Rebuilds a run from its seed and action log, stopping at `untilTick`. */
  static replay(map: MapData, seed: number, log: readonly LoggedAction[], untilTick: number): Sim {
    const sim = new Sim(map, buildGrid(map), seed);
    for (const entry of log) {
      if (entry.tick > untilTick) break;
      sim.runUntil(entry.tick);
      sim.apply(entry.action);
    }
    sim.runUntil(untilTick);
    return sim;
  }

  runUntil(tick: number): void {
    while (this.world.ticks < tick && this.world.status === 'running') this.step(TICK);
  }

  step(dt: number): void {
    const w = this.world;
    if (w.status !== 'running') return;
    w.t += dt;
    w.ticks++;
    updateDarkness(w);
    w.zombieHash.clear();
    w.civHash.clear();
    for (const z of w.zombies) w.zombieHash.insert(z);
    for (const c of w.civilians) if (isHealthy(c)) w.civHash.insert(c);

    updateVision(w, dt);
    updateLure(w, dt);
    updateFields(w, dt);
    updateSquads(w, dt);
    updateCrews(w, dt);
    updateVehicles(w, dt);
    updateSupplies(w, dt);
    updateMissions(w, dt);
    updateClearing(w, dt);
    updateTraffic(w, dt);
    updateDuties(w, dt);
    topUpUnits(w);
    updateStructures(w, dt);
    updateShelters(w, dt);
    updateHomes(w, dt);
    updateZombies(w, dt);
    updateCivilians(w, dt);
    updateOutbreaks(w, dt);
    updateProgress(w, dt);
    updatePlans(w, dt, (x0, y0, x1, y1, fortified) => this.barricade(x0, y0, x1, y1, fortified));
    collectFinds(w);
    updateArmy(w);
    updateCouncils(w);
    updatePanic(w, dt, this.calmingBuildings());
    updateWards(w, dt);
    this.cleanup(dt);
    updateCampaign(w);
    checkOutcome(w);
  }

  /** Records and performs an action. Failed actions are recorded too, so replays match exactly. */
  apply(action: Action): unknown {
    this.log.push({ tick: this.world.ticks, action });
    return this.perform(action);
  }

  begin(): void {
    this.apply({ kind: 'begin' });
  }

  get squadCost(): Cost {
    return scaleCost(COST.squad, this.world.mods.squadCost);
  }

  roleCost(role: SquadRole): Cost {
    const own = SQUAD_ROLES[role].cost;
    return own ? scaleCost(own, this.world.mods.squadCost) : this.squadCost;
  }

  /** Whether a capability has been earned; the UI shows locked ones with how to earn them. */
  unlocked(id: UnlockId): boolean {
    return isUnlocked(this.world, id);
  }

  use(ability: AbilityId, x = this.world.hq.x, y = this.world.hq.y): boolean {
    return this.apply({ kind: 'ability', ability, x, y }) as boolean;
  }

  setCurfew(on: boolean): boolean {
    return this.apply({ kind: 'curfew', on }) as boolean;
  }

  sealHome(home: Home): boolean {
    return this.apply({ kind: 'seal', home: home.id }) as boolean;
  }

  specialise(shelter: Shelter, role: Speciality): boolean {
    return this.apply({ kind: 'specialise', shelter: shelter.id, role }) as boolean;
  }

  setPatrol(squads: Squad[], route: Point[]): number {
    return this.apply({ kind: 'patrol', squads: squads.map((s) => s.id), route }) as number;
  }

  addPlan(trigger: PlanTrigger, action: PlanAction, label: string): boolean {
    return this.apply({ kind: 'plan', trigger, action, label }) !== undefined;
  }

  removePlan(id: number): void {
    this.apply({ kind: 'unplan', id });
  }

  addSector(polygon: Pt[], stance: Stance): boolean {
    return this.apply({ kind: 'sector', polygon, stance }) !== undefined;
  }

  setSectorStance(id: number, stance: Stance): void {
    this.apply({ kind: 'sector-stance', id, stance });
  }

  removeSector(id: number): void {
    this.apply({ kind: 'unsector', id });
  }

  addCorridor(points: Pt[]): boolean {
    return this.apply({ kind: 'corridor', points }) as boolean;
  }

  removeCorridor(id: number): void {
    this.apply({ kind: 'uncorridor', id });
  }

  setSupplyPriority(ref: string, resource: Resource, priority: 0 | 1 | 2): void {
    this.apply({ kind: 'supply-priority', ref, resource, priority });
  }

  addRoute(from: string, to: string, resource: Resource): SupplyRoute | undefined {
    return this.apply({ kind: 'route', from, to, resource }) as SupplyRoute | undefined;
  }

  /** `lorry`: a lorry id to keep on this route alone, or -1 to share it among them all. */
  editRoute(id: number, change: { keep?: number; lorry?: number }): void {
    this.apply({ kind: 'route-edit', id, ...change });
  }

  removeRoute(id: number): void {
    this.apply({ kind: 'unroute', id });
  }

  escort(squads: Squad[], vehicles: Vehicle[], civilian: number): boolean {
    return this.apply({ kind: 'escort', squads: squads.map((s) => s.id), vehicles: vehicles.map((v) => v.id), civilian }) as boolean;
  }

  gather(squads: Squad[], vehicles: Vehicle[]): number {
    return this.apply({ kind: 'gather', squads: squads.map((s) => s.id), vehicles: vehicles.map((v) => v.id) }) as number;
  }

  scout(squads: Squad[], vehicles: Vehicle[]): void {
    this.apply({ kind: 'scout', squads: squads.map((s) => s.id), vehicles: vehicles.map((v) => v.id) });
  }

  setDuties(shelter: Shelter, duties: { auto: boolean; scavenge: number; protect: number }): void {
    this.apply({ kind: 'duties', shelter: shelter.id, ...duties });
  }

  /** Sends squads into a building to clear and secure it. */
  clearBuilding(squads: Squad[], shelter: Shelter): number {
    return this.apply({ kind: 'clear', squads: squads.map((s) => s.id), shelter: shelter.id }) as number;
  }

  /** Squads hunt within a circle around a point; patrol cars circle its streets. */
  patrolArea(squads: Squad[], vehicles: Vehicle[], x: number, y: number, radius: number): number {
    return this.apply({ kind: 'patrol-area', squads: squads.map((s) => s.id), vehicles: vehicles.map((v) => v.id), x, y, radius }) as number;
  }

  releaseCure(): boolean {
    return this.apply({ kind: 'cure' }) as boolean;
  }

  goEndless(): boolean {
    return this.apply({ kind: 'endless' }) as boolean;
  }

  barricadeCost(x0: number, y0: number, x1: number, y1: number): number {
    return this.placeableBarricadeCells(x0, y0, x1, y1).length * COST.barricade.supplies;
  }

  placeBarricadeLine(x0: number, y0: number, x1: number, y1: number, fortified = false): number {
    return this.apply({ kind: 'barricade', x0, y0, x1, y1, fortified }) as number;
  }

  demolish(x: number, y: number): number {
    return this.apply({ kind: 'demolish', x, y }) as number;
  }

  canPlaceCheckpoint(x: number, y: number): boolean {
    return canPlaceCheckpoint(this.world, x, y);
  }

  placeCheckpoint(x: number, y: number): boolean {
    return this.apply({ kind: 'checkpoint', x, y }) as boolean;
  }

  /** `from`: a base ref (see baseList) to set out from; nearest to (x, y) if omitted. */
  placeSquad(x: number, y: number, from?: string, role: SquadRole = 'regular'): Squad | undefined {
    return this.apply({ kind: 'squad', x, y, from, role }) as Squad | undefined;
  }

  canBuild(x: number, y: number): boolean {
    return this.buildCell(x, y) >= 0;
  }

  /** The open cell a structure ordered at a point would go on (clicks just off a pavement snap to it), or -1. */
  private buildCell(x: number, y: number): number {
    const { grid } = this.world;
    const cell = grid.nearestOpen(grid.cellAt(x, y), BUILD_SNAP_CELLS);
    if (cell < 0 || !grid.inZone(cell) || grid.isEdge(cell) || this.blueprintCells().has(cell)) return -1;
    // Structures go up only in wards you hold.
    if (!inTerritory(this.world, { x: grid.centreX(cell), y: grid.centreY(cell) })) return -1;
    if (this.world.structures.some((s) => s.cell === cell)) return -1;
    return cell;
  }

  build(structure: StructureKind, x: number, y: number): boolean {
    return this.apply({ kind: 'build', structure, x, y }) as boolean;
  }

  recruitCrew(from?: string): boolean {
    return this.apply({ kind: 'crew', from }) as boolean;
  }

  /** `from`: a base ref; otherwise the base nearest `near` (or the command post). */
  commissionVehicle(vehicle: VehicleKind, from?: string, near?: Point): Vehicle | undefined {
    return this.apply({ kind: 'vehicle', vehicle, from, near }) as Vehicle | undefined;
  }

  /** `append` queues the drive after whatever the vehicles are already doing. */
  drive(vehicles: Vehicle[], x: number, y: number, append = false): number {
    return this.apply({ kind: 'drive', vehicles: vehicles.map((v) => v.id), x, y, append }) as number;
  }

  setBehaviour(squads: Squad[], vehicles: Vehicle[], set: Behaviour): void {
    this.apply({ kind: 'behaviour', squads: squads.map((s) => s.id), vehicles: vehicles.map((v) => v.id), set });
  }

  collect(van: Vehicle, squad: Squad): boolean {
    return this.apply({ kind: 'collect', vehicle: van.id, squad: squad.id }) as boolean;
  }

  /** A van or armoured carrier comes with its own squad. */
  vehicleCost(kind: VehicleKind): Cost {
    const own = VEHICLES[kind].cost;
    if (kind !== 'van' && kind !== 'apc') return own;
    const out: Cost = { ...own };
    for (const [r, v] of Object.entries(this.squadCost) as [keyof Cost, number][]) out[r] = (out[r] ?? 0) + v;
    return out;
  }

  /** `append` queues the post after the squads' current one. */
  orderDefend(squads: Squad[], x: number, y: number, append = false): number {
    return this.apply({ kind: 'defend', squads: squads.map((s) => s.id), x, y, append }) as number;
  }

  /** The area's state before an order, for undoing it (see `restoreArea`). */
  snapshotArea(polygon: Pt[]): AreaSnapshot {
    return snapshotArea(this.world, polygon);
  }

  restoreArea(snapshot: AreaSnapshot): void {
    this.apply({ kind: 'restore-area', snapshot });
  }

  orderSupplyRun(squads: Squad[], shelter: Shelter): number {
    return this.apply({ kind: 'supply', squads: squads.map((s) => s.id), shelter: shelter.id }) as number;
  }

  disbandSquads(squads: Squad[]): void {
    this.apply({ kind: 'disband', squads: squads.map((s) => s.id) });
  }

  setZoneDirective(directive: Directive): void {
    this.apply({ kind: 'zone-directive', directive });
  }

  setAreaDirective(polygon: Pt[], directive: Directive | null, target = -1): void {
    this.apply({ kind: 'area-directive', polygon, directive, target });
  }

  upgradeShelter(shelter: Shelter, upgrade: UpgradeId): boolean {
    return this.apply({ kind: 'upgrade', shelter: shelter.id, upgrade }) as boolean;
  }

  upgradeDefence(s: Structure, path: PathIndex): boolean {
    return this.apply({ kind: 'upgrade-defence', structure: s.id, path }) as boolean;
  }

  sell(s: Structure): boolean {
    return this.apply({ kind: 'sell', structure: s.id }) as boolean;
  }

  payUpkeep(s: Structure): boolean {
    return this.apply({ kind: 'pay-upkeep', structure: s.id }) as boolean;
  }

  annexWard(ward: Ward): boolean {
    return this.apply({ kind: 'annex', ward: ward.id }) as boolean;
  }

  developWard(ward: Ward): boolean {
    return this.apply({ kind: 'develop', ward: ward.id }) as boolean;
  }

  adoptPolicy(tree: TreeId): boolean {
    return this.apply({ kind: 'policy', tree }) as boolean;
  }

  callHelp(council: Council, help: HelpId): boolean {
    return this.apply({ kind: 'help', council: council.id, help }) as boolean;
  }

  sendSupplies(council: Council): boolean {
    return this.apply({ kind: 'send', council: council.id }) as boolean;
  }

  requestArmy(id: RequestId, x = this.world.hq.x, y = this.world.hq.y): boolean {
    return this.apply({ kind: 'army', request: id, x, y }) as boolean;
  }

  shelterAt(x: number, y: number): Shelter | undefined {
    return this.world.shelters.find((s) => s.active && pointInPolygon(x, y, s.pts));
  }

  homeAt(x: number, y: number): Home | undefined {
    return this.world.homes.find((h) => h.active && pointInPolygon(x, y, h.pts));
  }

  private perform(a: Action): unknown {
    const w = this.world;
    const squads = (ids: number[]) => w.squads.filter((s) => !s.dead && ids.includes(s.id));
    const vehicles = (ids: number[]) => w.vehicles.filter((v) => !v.dead && ids.includes(v.id));
    switch (a.kind) {
      case 'begin':
        return beginDay(w);
      case 'barricade':
        return this.barricade(a.x0, a.y0, a.x1, a.y1, a.fortified ?? false);
      case 'demolish':
        return this.removeAt(a.x, a.y);
      case 'checkpoint':
        return this.orderCheckpoint(a.x, a.y);
      case 'squad':
        return this.recruit(a.x, a.y, a.from, a.role ?? 'regular');
      case 'build':
        return this.orderStructure(a.structure, a.x, a.y);
      case 'crew': {
        if (!w.spend(CREW.cost, 'a work crew')) return false;
        const base = baseFor(w, a.from ?? 'hq', w.hq.x, w.hq.y);
        createCrew(w, base.x, base.y);
        w.say('info', 'good', `A new work crew is ready at ${base.name}`, base);
        return true;
      }
      case 'vehicle': {
        if ((a.vehicle === 'apc' || a.vehicle === 'heli' || a.vehicle === 'decoy') && !isUnlocked(w, a.vehicle)) return undefined;
        if (!w.spend(this.vehicleCost(a.vehicle), `a ${VEHICLE_TEXT[a.vehicle].name.toLowerCase()}`)) return undefined;
        const near = a.near ?? w.hq;
        const base = baseFor(w, a.from, near.x, near.y);
        const v = createVehicle(w, a.vehicle, base);
        const crewed = a.vehicle === 'van' || a.vehicle === 'apc';
        if (crewed) board(w, v, createSquad(w, v.x, v.y));
        w.say('info', 'good', `${VEHICLE_TEXT[a.vehicle].name} ready at ${base.name}${crewed ? ' with a squad aboard' : ''}`, v);
        return v;
      }
      case 'behaviour': {
        for (const s of w.squads) {
          if (!a.squads.includes(s.id)) continue;
          if (a.set.stance) s.stance = a.set.stance;
          if (a.set.fallBack !== undefined) s.fallBack = a.set.fallBack;
        }
        for (const v of w.vehicles) {
          if (!a.vehicles.includes(v.id)) continue;
          if (a.set.engage !== undefined) v.engage = a.set.engage;
          if (a.set.arrival) {
            v.arrival = a.set.arrival;
            if (v.arrival === 'hold' && v.state === 'patrolling') v.state = 'idle';
            if (v.arrival === 'patrol' && v.state === 'idle' && v.post) v.state = 'patrolling';
          }
        }
        return true;
      }
      case 'collect': {
        const v = w.vehicles.find((x) => x.id === a.vehicle && !x.dead);
        const squad = w.squads.find((s) => s.id === a.squad && !s.dead);
        return !!v && !!squad && orderCollect(w, v, squad);
      }
      case 'drive': {
        const vehicles = w.vehicles.filter((v) => !v.dead && a.vehicles.includes(v.id));
        if (a.append) {
          for (const v of vehicles) {
            if (v.path === null && v.queue.length === 0 && (v.state === 'idle' || v.state === 'patrolling')) orderVehicle(w, v, a.x, a.y);
            else v.queue.push({ x: a.x, y: a.y });
          }
          return vehicles.length;
        }
        for (const v of vehicles) {
          v.queue = [];
          clearMission(v);
        }
        const ok = vehicles.filter((v) => orderVehicle(w, v, a.x, a.y)).length;
        if (ok < vehicles.length) w.say('info', 'warn', "A vehicle can't reach that spot by road");
        return ok;
      }
      case 'defend':
        if (a.append) {
          for (const s of squads(a.squads)) s.queue.push({ x: a.x, y: a.y });
          return a.squads.length;
        }
        for (const s of squads(a.squads)) {
          s.queue = [];
          clearMission(s);
        }
        return this.defend(squads(a.squads), a.x, a.y);
      case 'restore-area':
        restoreArea(w, a.snapshot);
        return true;
      case 'supply': {
        const shelter = w.shelters[a.shelter];
        const ok = squads(a.squads).filter((s) => orderSupplyRun(w, s, shelter)).length;
        if (ok === 0) w.say('info', 'warn', `${shelter.name} has nothing to collect`);
        else w.say('supply', 'info', `${ok} squad(s) running supplies from ${shelter.name}`, shelter);
        return ok;
      }
      case 'disband':
        for (const s of squads(a.squads)) {
          s.dead = true;
          if (!s.elite) w.gain(scaleCost(this.squadCost, SQUAD.disbandRefund));
        }
        return undefined;
      case 'zone-directive':
        return setZoneDirective(w, a.directive);
      case 'area-directive':
        if (a.directive && a.directive !== 'normal') {
          const cost = orderCost(w);
          if (w.authority < cost) {
            w.say('info', 'warn', `Orders to the public need ${cost} authority`);
            return false;
          }
          w.authority -= cost;
        }
        return setAreaDirective(w, a.polygon, a.directive, a.target);
      case 'upgrade':
        return applyUpgrade(w, w.shelters[a.shelter], a.upgrade);
      case 'policy':
        return adopt(w, a.tree);
      case 'help':
        return w.councils[a.council] ? callHelp(w, w.councils[a.council], a.help) : false;
      case 'send':
        return w.councils[a.council] ? sendSupplies(w, w.councils[a.council]) : false;
      case 'upgrade-defence': {
        const s = w.structures.find((x) => x.id === a.structure);
        return s ? upgradeDefence(w, s, a.path) : false;
      }
      case 'sell': {
        const s = w.structures.find((x) => x.id === a.structure);
        if (!s || s.dead) return false;
        s.dead = true;
        w.gain(refundOf(w, s));
        w.structureVersion++;
        return true;
      }
      case 'pay-upkeep': {
        const s = w.structures.find((x) => x.id === a.structure);
        return s ? payUpkeep(w, s) : false;
      }
      case 'annex':
        return w.wards[a.ward] ? annex(w, w.wards[a.ward]) : false;
      case 'develop':
        return w.wards[a.ward] ? develop(w, w.wards[a.ward]) : false;
      case 'army':
        return request(w, a.request, a.x, a.y);
      case 'ability':
        return this.ability(a.ability, a.x, a.y);
      case 'curfew':
        return setCurfew(w, a.on);
      case 'seal': {
        const h = w.homes.find((x) => x.id === a.home);
        return !!h && sealHome(w, h);
      }
      case 'specialise':
        return specialise(w, w.shelters[a.shelter], a.role);
      case 'patrol': {
        if (!isUnlocked(w, 'patrols') || a.route.length === 0) return 0;
        const team = squads(a.squads);
        for (const s of team) {
          s.route = a.route.length > 1 ? a.route : null;
          s.routeIndex = 0;
          s.returnTo = null;
          orderDefend(w, s, a.route[0].x, a.route[0].y);
        }
        return team.length;
      }
      case 'plan':
        return addPlan(w, a.trigger, a.action, a.label);
      case 'unplan':
        return removePlan(w, a.id);
      case 'sector':
        return addSector(w, a.polygon, a.stance);
      case 'sector-stance': {
        const sector = w.sectors.find((s) => s.id === a.id);
        if (sector) sector.stance = a.stance;
        return !!sector;
      }
      case 'unsector':
        w.sectors = w.sectors.filter((s) => s.id !== a.id);
        return true;
      case 'corridor':
        return addCorridor(w, a.points);
      case 'uncorridor':
        removeCorridor(w, a.id);
        return true;
      case 'supply-priority':
        if (a.priority === 1) w.supplyPriority.delete(`${a.ref}:${a.resource}`);
        else w.supplyPriority.set(`${a.ref}:${a.resource}`, a.priority);
        w.supplyTimer = 0;
        return true;
      case 'route':
        return addRoute(w, a.from, a.to, a.resource);
      case 'route-edit': {
        const r = w.routes.find((x) => x.id === a.id);
        if (!r) return false;
        if (a.keep !== undefined) r.keep = Math.max(0, Math.round(a.keep));
        if (a.lorry !== undefined) r.lorry = w.vehicles.some((v) => v.id === a.lorry && v.kind === 'lorry' && !v.dead) ? a.lorry : -1;
        w.supplyTimer = 0;
        return true;
      }
      case 'unroute':
        w.routes = w.routes.filter((r) => r.id !== a.id);
        return true;
      case 'escort':
        return startEscort(w, [...squads(a.squads), ...vehicles(a.vehicles)], a.civilian);
      case 'gather':
        // Only squads and patrol cars pick things up.
        return startGather(w, [...squads(a.squads), ...vehicles(a.vehicles).filter((v) => v.kind === 'car')]);
      case 'scout':
        startScout(w, [...squads(a.squads), ...vehicles(a.vehicles).filter((v) => v.kind !== 'bus' && v.kind !== 'lorry')]);
        return true;
      case 'duties': {
        const s = w.shelters[a.shelter];
        if (!s) return false;
        s.duties = { auto: a.auto, scavenge: Math.max(0, Math.round(a.scavenge)), protect: Math.max(0, Math.round(a.protect)) };
        return true;
      }
      case 'clear': {
        const shelter = w.shelters[a.shelter];
        if (!shelter) return 0;
        const ok = squads(a.squads).filter((s) => {
          clearMission(s);
          return orderClear(w, s, shelter);
        }).length;
        if (ok === 0) w.say('info', 'warn', shelter.secured ? `${shelter.name} is already secured` : `No way in to ${shelter.name}`);
        return ok;
      }
      case 'patrol-area': {
        const r = Math.max(PATROL_RADIUS[0], Math.min(PATROL_RADIUS[1], a.radius));
        let ok = 0;
        for (const s of squads(a.squads)) {
          clearMission(s);
          s.route = null;
          s.queue = [];
          s.returnTo = null;
          s.stance = 'hunt';
          s.patrolRadius = r;
          if (orderDefend(w, s, a.x, a.y)) ok++;
        }
        for (const v of vehicles(a.vehicles)) {
          if (v.kind === 'bus' || v.kind === 'lorry') continue;
          clearMission(v);
          v.queue = [];
          v.patrolRadius = r;
          v.arrival = 'patrol';
          if (orderVehicle(w, v, a.x, a.y)) {
            v.post = { x: a.x, y: a.y };
            ok++;
          }
        }
        return ok;
      }
      case 'cure':
        return releaseCure(w);
      case 'endless':
        return goEndless(w);
    }
  }

  private ability(id: AbilityId, x: number, y: number): boolean {
    const w = this.world;
    if (!w.canAct) return false;
    switch (id) {
      case 'radio':
        return radioBroadcast(w);
      case 'fireworks':
        return fireworks(w, x, y);
      case 'firebreak':
        return firebreak(w, this.homeAt(x, y));
      case 'closeBridge':
        return closeBridge(w, x, y);
      case 'vaccinate':
        return vaccinate(w, x, y);
    }
  }

  /**
   * Pays for a barricade line and queues it; a crew builds it cell by cell, starting nearest HQ.
   * A fortified wall costs twice as much per cell and holds twice as long.
   */
  private barricade(x0: number, y0: number, x1: number, y1: number, fortified = false): number {
    const w = this.world;
    if (!w.canAct || (fortified && !isUnlocked(w, 'fortifiedWall'))) return 0;
    const perCell = COST.barricade.supplies * (fortified ? 2 : 1);
    let cells = this.placeableBarricadeCells(x0, y0, x1, y1);
    const affordable = Math.min(cells.length, Math.floor(w.stock.supplies / perCell));
    if (affordable < cells.length) w.say('info', 'warn', 'Not enough supplies for the whole barricade');
    if (affordable === 0) return 0;
    cells = cells.slice(0, affordable);
    const nearStart = Math.hypot(w.grid.centreX(cells[0]) - w.hq.x, w.grid.centreY(cells[0]) - w.hq.y);
    const nearEnd = Math.hypot(w.grid.centreX(cells[cells.length - 1]) - w.hq.x, w.grid.centreY(cells[cells.length - 1]) - w.hq.y);
    if (nearEnd < nearStart) cells.reverse();
    w.stock.supplies -= affordable * perCell;
    addJob(w, 'barricade', cells, Math.min(255, Math.round(BARRICADE.hp * (fortified ? 2 : 1) * w.mods.barricadeHp)));
    return affordable;
  }

  private orderCheckpoint(x: number, y: number): boolean {
    const w = this.world;
    if (!canPlaceCheckpoint(w, x, y) || this.blueprintCells().has(w.grid.cellAt(x, y))) {
      w.say('info', 'warn', `Checkpoints go on open ground within ${CHECKPOINT.maxEdgeCells * 3} m of the cordon`);
      return false;
    }
    if (!w.spend(COST.checkpoint, 'a checkpoint')) return false;
    addJob(w, 'checkpoint', [w.grid.cellAt(x, y)]);
    return true;
  }

  private orderStructure(kind: StructureKind, x: number, y: number): boolean {
    const w = this.world;
    // Sirens are sounded from buildings (a shelter upgrade), not built.
    if (kind === 'siren') return false;
    if (kind in UNLOCKS && !isUnlocked(w, kind as UnlockId)) return false;
    const cell = this.buildCell(x, y);
    if (cell < 0) {
      w.say('info', 'warn', 'That needs open ground inside the cordon');
      return false;
    }
    if (!w.spend(structureCost(w, kind), STRUCTURE_TEXT[kind].name.toLowerCase())) return false;
    addJob(w, kind, [cell]);
    return true;
  }

  /** Cells already promised to an unbuilt order. */
  private blueprintCells(): Set<number> {
    return new Set(this.world.jobs.flatMap((j) => j.cells));
  }

  /** Removes barricades (refunding 1 material each) and any checkpoint under the cursor. */
  private removeAt(x: number, y: number): number {
    const w = this.world;
    const { grid } = w;
    const r = Math.ceil(DEMOLISH_RADIUS / CELL);
    const centre = grid.cellAt(x, y);
    if (centre < 0 || !w.canAct) return 0;
    const cx = centre % grid.w;
    const cy = Math.floor(centre / grid.w);
    let removed = 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const i = grid.cellAt((cx + dx + 0.5) * CELL, (cy + dy + 0.5) * CELL);
        if (i < 0 || grid.barricade[i] === 0) continue;
        if (Math.hypot(grid.centreX(i) - x, grid.centreY(i) - y) > DEMOLISH_RADIUS) continue;
        grid.barricade[i] = 0;
        removed++;
      }
    }
    if (removed > 0) {
      w.stock.supplies += removed;
      w.barricadesChanged();
    }
    if (removeCheckpointNear(w, x, y, DEMOLISH_RADIUS)) removed++;
    removed += cancelJobsNear(w, x, y, DEMOLISH_RADIUS, (job, cells) => {
      if (job.kind === 'barricade') w.gain({ supplies: cells * COST.barricade.supplies });
      else if (job.kind === 'checkpoint') w.gain(COST.checkpoint);
      else if (job.kind === 'firebreak') w.gain(ABILITY.firebreak.cost);
      else w.gain(structureCost(w, job.kind));
    });
    for (const s of w.structures) {
      if (s.dead || Math.hypot(s.x - x, s.y - y) > DEMOLISH_RADIUS) continue;
      s.dead = true;
      w.gain(refundOf(w, s));
      w.structureVersion++;
      removed++;
    }
    return removed;
  }

  /** Recruits a squad at the nearest base; it marches to where it was placed. */
  private recruit(x: number, y: number, from: string | undefined, role: SquadRole): Squad | undefined {
    const w = this.world;
    const cell = w.grid.cellAt(x, y);
    if (cell < 0 || !w.grid.open(cell) || w.grid.isEdge(cell)) return undefined;
    if (role !== 'regular' && !isUnlocked(w, role)) return undefined;
    if (!w.spend(this.roleCost(role), role === 'regular' ? 'a squad' : UNLOCKS[role].name.toLowerCase())) return undefined;
    const base = baseFor(w, from, x, y);
    // An empty van parked at that base gives the new squad a lift.
    const van = w.vehicles.find((v) => v.kind === 'van' && !v.dead && v.state === 'idle' && !v.cargo && Math.hypot(base.x - v.x, base.y - v.y) < VAN_AT_BASE_M);
    if (van) {
      const squad = createSquad(w, van.x, van.y, role);
      board(w, van, squad);
      if (orderVehicle(w, van, x, y)) return squad;
      // No road there: it walks instead.
      van.cargo = null;
      w.squads.push(squad);
      if (!orderDefend(w, squad, x, y)) w.say('info', 'warn', "The new squad can't reach that spot; it is holding at base");
      return squad;
    }
    const squad = createSquad(w, base.x, base.y, role);
    if (!orderDefend(w, squad, x, y)) w.say('info', 'warn', "The new squad can't reach that spot; it is holding at base");
    return squad;
  }

  /** Posts the squads in a ring around a point; returns how many could get there. */
  private defend(squads: Squad[], x: number, y: number): number {
    let ok = 0;
    squads.forEach((s, k) => {
      // The player's order replaces any plan to go back to an old post.
      s.returnTo = null;
      const angle = (k / squads.length) * Math.PI * 2;
      const r = squads.length > 1 ? SQUAD.defendSpacing : 0;
      if (orderDefend(this.world, s, x + Math.cos(angle) * r, y + Math.sin(angle) * r)) ok++;
    });
    if (ok < squads.length) this.world.say('info', 'warn', "Some squads can't reach that spot");
    return ok;
  }

  private calmingBuildings(): number {
    let n = 0;
    for (const s of this.world.shelters) if (s.active && !s.overrun && KIND_TRAITS[s.kind].calming) n++;
    return n;
  }

  private placeableBarricadeCells(x0: number, y0: number, x1: number, y1: number): number[] {
    const { grid } = this.world;
    const blocked = new Set(this.world.squads.map((s) => grid.cellAt(s.x, s.y)));
    for (const c of this.world.checkpoints) for (const i of c.cells) blocked.add(i);
    for (const i of this.blueprintCells()) blocked.add(i);
    return lineCells(grid, x0, y0, x1, y1).filter(
      (i) => !grid.solid(i) && grid.barricade[i] === 0 && !blocked.has(i) && inTerritory(this.world, { x: grid.centreX(i), y: grid.centreY(i) }),
    );
  }

  private cleanup(dt: number): void {
    const w = this.world;
    w.zombies = w.zombies.filter((z) => !z.dead);
    w.civilians = w.civilians.filter((c) => !c.dead);
    w.squads = w.squads.filter((s) => !s.dead);
    w.crews = w.crews.filter((c) => !c.dead);
    w.vehicles = w.vehicles.filter((v) => !v.dead);
    for (const s of w.shots) s.age += dt;
    w.shots = w.shots.filter((s) => s.age < SHOT_TTL);
    w.bashes = w.bashes.filter((b) => w.t - b.t < ALERTS.bashSeconds);
  }
}

export function lineCells(grid: Grid, x0: number, y0: number, x1: number, y1: number): number[] {
  const clamp = (v: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(v / CELL)));
  let cx = clamp(x0, grid.w);
  let cy = clamp(y0, grid.h);
  const ex = clamp(x1, grid.w);
  const ey = clamp(y1, grid.h);
  const dx = Math.abs(ex - cx);
  const dy = -Math.abs(ey - cy);
  const sx = cx < ex ? 1 : -1;
  const sy = cy < ey ? 1 : -1;
  let err = dx + dy;
  const cells: number[] = [];
  for (;;) {
    cells.push(cy * grid.w + cx);
    if (cx === ex && cy === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      cx += sx;
    }
    if (e2 <= dx) {
      err += dx;
      cy += sy;
    }
  }
  return cells;
}

export const selectIn = <T extends { x: number; y: number }>(items: T[], polygon: Pt[]): T[] =>
  items.filter((i) => pointInPolygon(i.x, i.y, polygon));
