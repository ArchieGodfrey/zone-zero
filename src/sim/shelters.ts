import { evolve } from './virus.ts';
import { effectiveGuards, protectorShield } from './duties.ts';
import { stockShelter, storeOf } from './supplies.ts';
import { emptyStock } from './types.ts';
import { completeStructure } from './structures.ts';
import { reportOutbreak } from './outbreaks.ts';
import { polygonArea, polygonCentroid } from '../map/geom.ts';
import { CELL, entranceCells } from '../map/grid.ts';
import type { PoiKind } from '../map/types.ts';
import { fire } from './combat.ts';
import { BARRICADE, NIGHT, PANIC, PRODUCTION, SHELTER, SQUAD, UNSTAFFED_OUTPUT, SIREN, SIREN_PREVIEW_M, AUTHORITY, STRUCTURES, VIRUS } from './config.ts';
import { openDoor } from './homes.ts';
import { headline } from './narrative.ts';
import { addPanic } from './panic.ts';
import { createSquad } from './squads.ts';
import type { Cost, Resource } from './types.ts';
import type { Civilian, Shelter, World } from './world.ts';

export interface KindTraits {
  label: string;
  /** What the building does for you from the moment it's inside the cordon. */
  capability: string;
  capacityMul: number;
  freeGuards: number;
  startsTreating: boolean;
  stationedSquad: boolean;
  fireCrew: boolean;
  calming: boolean;
  canDispense: boolean;
}

const BASE: Omit<KindTraits, 'label' | 'capability'> = {
  capacityMul: 1,
  freeGuards: 0,
  startsTreating: false,
  stationedSquad: false,
  fireCrew: false,
  calming: false,
  canDispense: false,
};

export const KIND_TRAITS: Record<PoiKind, KindTraits> = {
  hospital: { ...BASE, label: 'Hospital', capability: 'Treatment ward: cures infected arrivals (1 medicine each)', capacityMul: 1.2, startsTreating: true },
  police: { ...BASE, label: 'Police station', capability: 'Stationed squad and armed guards', capacityMul: 0.8, freeGuards: 1, stationedSquad: true },
  fire: { ...BASE, label: 'Fire station', capability: 'Fire crew: repairs barricades within 90 m', capacityMul: 0.8, fireCrew: true },
  school: { ...BASE, label: 'School', capability: 'Large halls: room for many', capacityMul: 1.6 },
  pharmacy: { ...BASE, label: 'Pharmacy', capability: 'Can open a dispensary to treat the infected', capacityMul: 0.6, canDispense: true },
  supermarket: { ...BASE, label: 'Supermarket', capability: 'Food store' },
  hardware: { ...BASE, label: 'Hardware store', capability: 'Building supplies', capacityMul: 0.8 },
  community: { ...BASE, label: 'Community building', capability: 'Calming: community leaders soothe the public' },
  fuel: { ...BASE, label: 'Petrol station', capability: 'Fuel for cars and buses; the pumps keep running unstaffed', capacityMul: 0.4 },
};

export type UpgradeId = 'walls' | 'guards' | 'screening' | 'dispensary' | 'floodlights' | 'repair' | 'siren';

export interface UpgradeOption {
  id: UpgradeId;
  label: string;
  detail: string;
  /** null when maxed out or not available for this shelter. */
  cost: Cost | null;
}

export function createShelters(w: World): void {
  for (const b of w.map.buildings) {
    if (!b.poi) continue;
    const doors = entranceCells(w.grid, b.pts, Math.min(SHELTER.maxDoors, 1 + Math.floor(polygonArea(b.pts) / SHELTER.m2PerDoor)));
    if (doors.length === 0) continue;
    const id = w.shelters.length;
    for (const d of doors) w.doorOf[d] = id;
    const traits = KIND_TRAITS[b.poi];
    const [x, y] = polygonCentroid(b.pts);
    const capacity = Math.round(polygonArea(b.pts) * b.levels * SHELTER.capacityPerM2Level * traits.capacityMul);
    w.shelters.push({
      id,
      kind: b.poi,
      name: b.name ?? traits.label,
      x,
      y,
      pts: b.pts,
      levels: b.levels,
      doors,
      capacity: Math.min(SHELTER.maxCapacity, Math.max(SHELTER.minCapacity, capacity)),
      occupants: 0,
      incubating: [],
      hp: SHELTER.baseHp,
      walls: 0,
      guards: traits.freeGuards,
      screening: false,
      treatment: false,
      floodlights: false,
      discovered: false,
      overrun: false,
      active: false,
      accepting: false,
      lastAttackedAt: -Infinity,
      guardCooldown: 0,
      stock: 0,
      store: emptyStock(),
      hungry: false,
      duties: { auto: true, scavenge: 0, protect: 0 },
      scavenging: { out: 0, back: 0 },
      protectors: 0,
      starvingCarry: 0,
      crewTimer: 0,
      sirenReadyAt: 0,
      securedFor: 0,
      secured: false,
      speciality: null,
    });
  }
}

export const maxHp = (w: World, s: Shelter) => SHELTER.baseHp * (1 + SHELTER.wallsHpBonus * s.walls) * w.mods.shelterHp;
export const headcount = (s: Shelter) => s.occupants + s.incubating.length;
export const isOccupied = (s: Shelter) => s.active && !s.overrun && headcount(s) > 0;
export const isOpen = (s: Shelter) => s.active && !s.overrun;

export function productionPerSecond(w: World, s: Shelter): { resource: Resource; perSec: number } | null {
  const out = PRODUCTION[s.kind];
  if (!out || !isOpen(s)) return null;
  const size = Math.min(2, Math.max(0.3, s.capacity / SHELTER.productionReferenceCapacity));
  const unstaffed = UNSTAFFED_OUTPUT[s.kind] ?? SHELTER.unstaffedShare;
  const staffing = unstaffed + (1 - unstaffed) * Math.min(1, headcount(s) / SHELTER.fullStaff);
  const riot = w.panic >= PANIC.bands.riot ? PANIC.riotProduction : 1;
  return { resource: out.resource, perSec: out.perSec * size * staffing * w.mods.production * riot };
}

/** Opens shelters inside the cordon and puts their built-in capabilities to work. */
export function activateShelters(w: World): void {
  for (const s of w.shelters) {
    if (s.active || !w.grid.pointInZone(s.x, s.y)) continue;
    const traits = KIND_TRAITS[s.kind];
    s.active = true;
    s.hp = maxHp(w, s);
    stockShelter(w, s);
    s.treatment = traits.startsTreating || w.mods.fieldHospitals;
    refreshAccepting(w, s);
  }
}

/** Police stations put their officers at your disposal once you have eyes on the station. */
export function deployStationedSquad(w: World, s: Shelter): void {
  if (!KIND_TRAITS[s.kind].stationedSquad || s.overrun) return;
  const door = openDoor(w, s.doors);
  if (door < 0) return;
  createSquad(w, w.grid.centreX(door), w.grid.centreY(door));
  w.say('squad-deployed', 'good', `Officers from ${s.name} are authority by`, s);
}

export function admit(w: World, s: Shelter, c: Civilian): boolean {
  if (!s.accepting) return false;
  if (c.incubation >= 0) {
    const miss = w.panic >= PANIC.bands.panicked ? PANIC.screeningMissWhenPanicked : 0;
    const store = storeOf(w, s);
    if ((s.treatment || w.t < w.medicsUntil) && store.medicine >= 1) {
      store.medicine -= 1;
      w.stats.cured++;
      s.occupants++;
    } else if (s.screening && w.rng.next() >= miss) {
      // Caught at the door: held in isolation, which is also a sample for the lab.
      c.dead = true;
      w.stats.quarantined++;
      w.samples++;
      w.gainAuthority(AUTHORITY.quarantined, 'quarantines');
      return false;
    } else {
      s.incubating.push(c.incubation);
    }
  } else {
    s.occupants++;
  }
  refreshAccepting(w, s);
  return true;
}

export function damageShelter(w: World, s: Shelter, amount: number): void {
  if (w.t - s.lastAttackedAt > SHELTER.attackAlertInterval) {
    w.say('shelter-attacked', 'warn', `${s.name} is under attack`, s);
  }
  s.lastAttackedAt = w.t;
  s.hp -= amount * (1 - protectorShield(s));
  if (s.hp <= 0) overrun(w, s);
}

export function updateShelters(w: World, dt: number): void {
  consumeRations(w, dt);
  for (const s of w.shelters) {
    if (!s.active) continue;
    if (s.incubating.length > 0) {
      let turned = 0;
      s.incubating = s.incubating.map((t) => t - dt).filter((t) => (t > 0 ? true : (turned++, false)));
      if (turned > 0 && s.speciality === 'quarantine') {
        // Held in isolation: they turn, but nobody else is caught and nothing gets out.
        w.stats.turned += turned;
        w.samples += turned;
      } else if (turned > 0) insideOutbreak(w, s, turned);
    }
    if (s.overrun) continue;

    produce(w, s, dt);
    if (s.hungry) starve(w, s, dt);
    if (w.t - s.lastAttackedAt > SHELTER.regenDelay) s.hp = Math.min(maxHp(w, s), s.hp + SHELTER.regenPerSec * dt);
    if (effectiveGuards(s) > 0) guard(w, s, dt);
    if (KIND_TRAITS[s.kind].fireCrew) repairBarricades(w, s, dt);
  }
}

/** Takes up to `max` of a shelter's collected stock for a supply run. */
export function takeStock(s: Shelter, max: number): number {
  const n = Math.floor(Math.min(s.stock, max));
  s.stock -= n;
  return n;
}

export function upgradeOptions(w: World, s: Shelter): UpgradeOption[] {
  const max = maxHp(w, s);
  if (s.overrun) {
    return [
      {
        id: 'repair',
        label: 'Reclaim',
        detail: 'Clear it out and reopen the doors',
        cost: { supplies: Math.ceil(max * SHELTER.reclaimShare) },
      },
    ];
  }
  const traits = KIND_TRAITS[s.kind];
  const options: UpgradeOption[] = [
    {
      id: 'repair',
      label: 'Repair',
      detail: `Restore ${Math.ceil(max - s.hp)} HP`,
      cost: s.hp < max - 0.5 ? { supplies: Math.max(5, Math.ceil((max - s.hp) * SHELTER.repairPerHp)) } : null,
    },
    {
      id: 'walls',
      label: s.walls < SHELTER.maxWalls ? `Reinforce walls (Lv ${s.walls + 1})` : 'Walls maxed',
      detail: `+${SHELTER.wallsHpBonus * 100}% max HP`,
      cost: s.walls < SHELTER.maxWalls ? SHELTER.wallsCost[s.walls] : null,
    },
    {
      id: 'guards',
      label: s.guards < SHELTER.maxGuards ? `Arm guards (Lv ${s.guards + 1})` : 'Guards maxed',
      detail: 'Shoot zombies near the building (1 ammo per shot)',
      cost: s.guards < SHELTER.maxGuards ? SHELTER.guardsCost[s.guards] : null,
    },
  ];
  const recharge = Math.ceil(s.sirenReadyAt - w.t);
  options.push({
    id: 'siren',
    label: recharge > 0 ? `Siren recharging (${recharge} s)` : 'Sound the siren',
    detail: `For a minute, every zombie within ~${SIREN_PREVIEW_M} m of street comes here`,
    cost: recharge > 0 ? null : STRUCTURES.siren.cost,
  });
  if (w.equipment.has('floodlights') && !s.floodlights) {
    options.push({ id: 'floodlights', label: 'Install floodlights', detail: 'Full view around the building, day and night', cost: SHELTER.floodlightsCost });
  }
  if (traits.canDispense && !s.treatment) {
    options.push({ id: 'dispensary', label: 'Open dispensary', detail: 'Cure infected arrivals (1 medicine each)', cost: SHELTER.dispensaryCost });
  }
  if (!s.treatment) {
    options.push({
      id: 'screening',
      label: s.screening ? 'Screening in place' : 'Screen arrivals',
      detail: 'Turn the infected away at the door',
      cost: s.screening ? null : SHELTER.screeningCost,
    });
  }
  return options;
}

export function applyUpgrade(w: World, s: Shelter, id: UpgradeId): boolean {
  const option = upgradeOptions(w, s).find((o) => o.id === id);
  if (!option || option.cost === null || !w.spend(option.cost, option.label.toLowerCase())) return false;
  switch (id) {
    case 'repair':
      s.overrun = false;
      s.hp = maxHp(w, s);
      break;
    case 'walls': {
      const before = maxHp(w, s);
      s.walls++;
      s.hp += maxHp(w, s) - before;
      break;
    }
    case 'guards':
      s.guards++;
      break;
    case 'screening':
      s.screening = true;
      break;
    case 'dispensary':
      s.treatment = true;
      break;
    case 'floodlights':
      s.floodlights = true;
      break;
    case 'siren': {
      const door = openDoor(w, s.doors);
      const siren = completeStructure(w, 'siren', door >= 0 ? door : s.doors[0]);
      siren.building = s.id;
      s.sirenReadyAt = w.t + SIREN.seconds + SIREN.recharge;
      break;
    }
  }
  refreshAccepting(w, s);
  return true;
}

export function refreshAccepting(w: World, s: Shelter): void {
  const accepting = isOpen(s) && headcount(s) < s.capacity;
  if (accepting === s.accepting) return;
  s.accepting = accepting;
  w.sheltersDirty = true;
  w.fieldTimer = 0;
  if (!accepting && isOpen(s)) w.say('shelter-full', 'info', `${s.name} is full`, s);
}

/**
 * Each shelter feeds its own people from its own store; squads are fed by the command post. A
 * shelter that runs out goes hungry, and its people start to leave.
 */
function consumeRations(w: World, dt: number): void {
  let hungry = 0;
  for (const s of w.shelters) {
    if (!isOpen(s)) {
      s.hungry = false;
      continue;
    }
    const store = storeOf(w, s);
    const need = headcount(s) * SHELTER.rationsPerOccupantPerSec * dt;
    const wasHungry = s.hungry;
    s.hungry = need > 0 && store.supplies < need;
    store.supplies = Math.max(0, store.supplies - need);
    if (s.hungry) hungry++;
    if (s.hungry && !wasHungry) {
      w.say('starving', 'danger', `${s.name} has run out of food: people are leaving`, s);
      addPanic(w, PANIC.starving / 4, 'hunger');
    }
  }
  w.stock.supplies = Math.max(0, w.stock.supplies - w.squads.length * SQUAD.rationsPerSec * dt);
  if (hungry > 0 && !w.starving) headline(w, 'starving');
  if (hungry > 0) addPanic(w, PANIC.starvingPerSec * Math.min(1, hungry / 3) * dt, 'hunger');
  w.starving = hungry > 0;
}

/** Stores only run down; the one exception is a workshop, which turns salvage into supplies. */
function produce(w: World, s: Shelter, dt: number): void {
  if (s.speciality !== 'workshop') return;
  const staffing = Math.min(1, headcount(s) / SHELTER.fullStaff);
  const amount = WORKSHOP_MATERIALS_PER_SEC * staffing * dt;
  storeOf(w, s).supplies += amount;
  w.stats.gathered.supplies += amount;
}

const WORKSHOP_MATERIALS_PER_SEC = 0.4;

function starve(w: World, s: Shelter, dt: number): void {
  if (s.occupants <= 0) return;
  s.starvingCarry += SHELTER.starvingLeavePerSec * dt;
  while (s.starvingCarry >= 1 && s.occupants > 0) {
    s.starvingCarry -= 1;
    const door = openDoor(w, s.doors);
    if (door < 0) return;
    s.occupants--;
    const p = w.pointIn(door);
    w.spawnCivilian(p.x, p.y, 'evacuate');
  }
  refreshAccepting(w, s);
}

function guard(w: World, s: Shelter, dt: number): void {
  s.guardCooldown -= dt;
  const store = storeOf(w, s);
  if (s.guardCooldown > 0 || store.ammo < 1) return;
  const target = w.zombieHash.nearest(s.x, s.y, SHELTER.guardRange, (z) => !z.dead && (!z.camo || z.visible));
  if (!target) return;
  store.ammo -= 1;
  const lit = s.floodlights ? 0 : NIGHT.squadAccuracy * w.dark;
  fire(w, s.x, s.y, target, SHELTER.guardAccuracy + w.mods.squadAccuracy - lit);
  s.guardCooldown = SHELTER.guardReload[effectiveGuards(s) - 1];
}

function repairBarricades(w: World, s: Shelter, dt: number): void {
  s.crewTimer += dt * SHELTER.fireCrewRepairPerSec;
  if (s.crewTimer < 1) return;
  s.crewTimer -= 1;
  const { grid } = w;
  const full = Math.min(255, Math.round(BARRICADE.hp * w.mods.barricadeHp));
  const r = Math.ceil(SHELTER.fireCrewRadius / CELL);
  const cx = Math.floor(s.x / CELL);
  const cy = Math.floor(s.y / CELL);
  let repaired = 0;
  for (let y = Math.max(0, cy - r); y <= Math.min(grid.h - 1, cy + r) && repaired < SHELTER.fireCrewCells; y++) {
    for (let x = Math.max(0, cx - r); x <= Math.min(grid.w - 1, cx + r) && repaired < SHELTER.fireCrewCells; x++) {
      const i = y * grid.w + x;
      const hp = grid.barricade[i];
      if (hp === 0 || hp >= full) continue;
      grid.barricade[i] = hp + 1;
      repaired++;
    }
  }
  if (repaired > 0) w.barricadeVersion++;
}

function insideOutbreak(w: World, s: Shelter, turned: number): void {
  const infected = Math.min(s.occupants, Math.ceil(s.occupants * SHELTER.insideOutbreakShare));
  s.occupants -= infected;
  w.stats.turned += turned + infected;
  spawnAtDoors(w, s, Math.min(SHELTER.maxSpawnOnOverrun, turned + infected), (x, y) => w.spawnZombie(x, y));
  reportOutbreak(w, s, true);
  w.say('shelter-outbreak', 'danger', `Infection broke out inside ${s.name}`, s);
  addPanic(w, PANIC.shelterOverrun / 2, 'shelters');
  refreshAccepting(w, s);
}

function overrun(w: World, s: Shelter): void {
  const people = headcount(s);
  const turned = Math.round(people * SHELTER.overrunZombieShare);
  s.occupants = 0;
  s.incubating = [];
  s.overrun = true;
  s.hp = 0;
  s.stock = 0;
  w.stats.turned += turned;
  w.stats.sheltersOverrun++;
  evolve(w, VIRUS.points.shelterOverrun);
  w.day.sheltersOverrun++;
  spawnAtDoors(w, s, Math.min(SHELTER.maxSpawnOnOverrun, turned), (x, y) => w.spawnZombie(x, y));
  spawnAtDoors(w, s, Math.min(SHELTER.maxSurvivorsOnOverrun, people - turned), (x, y) => w.spawnCivilian(x, y, 'flee'));
  addPanic(w, PANIC.shelterOverrun, 'shelters', s);
  w.say('shelter-overrun', 'danger', `${s.name} has been overrun`, s);
  headline(w, 'shelter-overrun', `at ${s.name}`);
  refreshAccepting(w, s);
}

function spawnAtDoors(w: World, s: Shelter, n: number, spawn: (x: number, y: number) => void): void {
  for (let i = 0; i < n; i++) {
    const door = openDoor(w, s.doors);
    if (door < 0) return;
    const p = w.pointIn(door);
    spawn(p.x, p.y);
  }
}
