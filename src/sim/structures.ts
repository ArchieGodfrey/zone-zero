import { scaleCost } from './types.ts';
import { isDefence, nestAim, nestDamage, nestPierces, nestRange, nestReload, signalBonus } from './defences.ts';
import { stockStructure } from './supplies.ts';
import { emptyStock } from './types.ts';
import { fire } from './combat.ts';
import { GUN_NEST, NIGHT, SIREN, AUTHORITY, STRUCTURES, SUPPORT, type StructureKind } from './config.ts';
import { relievePanic } from './panic.ts';
import type { Structure, World } from './world.ts';

export const STRUCTURE_TEXT: Record<StructureKind, { name: string; effect: string }> = {
  watchtower: { name: 'Watchtower', effect: 'Watches 70 m around it, as well by night as by day' },
  gunNest: { name: 'Gun nest', effect: 'Shoots zombies within 26 m, using your ammo' },
  siren: { name: 'Siren', effect: 'For a minute, draws every zombie within earshot to it' },
  depot: { name: 'Supply depot', effect: 'A forward base: supply runs unload here and crews set out from here' },
  testingTent: { name: 'Testing tent', effect: 'Screens everyone walking past and quarantines the carriers it catches' },
  fieldHospital: { name: 'Field hospital', effect: 'Cures infected people nearby before they turn (1 medicine each)' },
  foodPoint: { name: 'Food point', effect: 'Hands out food, calming the city' },
  generator: { name: 'Floodlit generator', effect: `Lights the street: full view ${SUPPORT.generator.vision} m around, night and day` },
  requisition: { name: 'Requisition post', effect: `Collects supplies from the streets around it by day (${SUPPORT.requisition.suppliesPerSec * 60} a minute), sent to the command post` },
  noiseTrap: { name: 'Noise trap', effect: `Rattles for ${SUPPORT.noiseTrap.sounds} s every minute, drawing zombies in` },
};

const PIERCE_M = 2.5;

/** What a structure costs now: policies can make building cheaper. */
export const structureCost = (w: World, kind: StructureKind) => scaleCost(STRUCTURES[kind].cost, w.mods.structureCost);

export function completeStructure(w: World, kind: StructureKind, cell: number): Structure {
  const s: Structure = {
    id: w.newId(),
    kind,
    x: w.grid.centreX(cell),
    y: w.grid.centreY(cell),
    cell,
    hp: STRUCTURES[kind].hp,
    cooldown: 0,
    until: kind === 'siren' ? w.t + SIREN.seconds : Infinity,
    lastAttackedAt: -Infinity,
    dead: false,
    building: -1,
    store: emptyStock(),
    paths: isDefence(kind) ? [0, 0, 0] : undefined,
    spent: {},
    builtAt: w.t,
  };
  if (kind !== 'siren') stockStructure(s, STRUCTURES[kind].cost);
  w.structures.push(s);
  w.structureVersion++;
  const where = w.places.describe(s.x, s.y);
  w.say('info', 'good', kind === 'siren' ? `Siren sounding ${where}` : `${STRUCTURE_TEXT[kind].name} built ${where}`, s);
  return s;
}

export function updateStructures(w: World, dt: number): void {
  let changed = false;
  for (const s of w.structures) {
    if (s.dead) continue;
    if (w.t >= s.until) {
      s.dead = true;
      changed = true;
      continue;
    }
    if (s.idle) continue;
    support(w, s, dt);
    if (s.kind !== 'gunNest') continue;
    s.cooldown -= dt;
    if (s.cooldown > 0 || s.store.ammo < 1) continue;
    // Stalkers are only a target once something has spotted them.
    const target = w.zombieHash.nearest(s.x, s.y, nestRange(s), (z) => !z.dead && (!z.camo || z.visible));
    if (!target) continue;
    s.store.ammo -= 1;
    const aim = GUN_NEST.accuracy + w.mods.squadAccuracy - NIGHT.squadAccuracy * w.dark + nestAim(s) + signalBonus(w, s);
    fire(w, s.x, s.y, target, aim, nestDamage(s));
    if (nestPierces(s)) {
      const behind = w.zombieHash.nearest(target.x, target.y, PIERCE_M, (z) => !z.dead && z !== target && (!z.camo || z.visible));
      if (behind) fire(w, s.x, s.y, behind, aim, nestDamage(s));
    }
    s.cooldown = nestReload(s);
  }
  if (changed || w.structures.some((s) => s.dead)) {
    w.structures = w.structures.filter((s) => !s.dead);
    w.structureVersion++;
  }
}

export function damageStructure(w: World, s: Structure): void {
  s.hp -= 1;
  s.lastAttackedAt = w.t;
  if (s.hp > 0) return;
  s.dead = true;
  w.structureVersion++;
  w.say('info', 'warn', `${STRUCTURE_TEXT[s.kind].name} destroyed ${w.places.describe(s.x, s.y)}`, s);
}

/** Lures sounding now: sirens, and noise traps during their rattle. */
export const activeSirens = (w: World) => w.structures.filter((s) => !s.dead && (s.kind === 'siren' || (s.kind === 'noiseTrap' && rattling(w, s))));

const rattling = (w: World, s: Structure) => (w.t + s.id) % SUPPORT.noiseTrap.every < SUPPORT.noiseTrap.sounds;

/** The support structures' effects on the people around them. */
function support(w: World, s: Structure, dt: number): void {
  switch (s.kind) {
    case 'testingTent': {
      for (const c of w.civilians) {
        if (c.dead || c.incubation < 0 || Math.hypot(c.x - s.x, c.y - s.y) > SUPPORT.testingTent.radius) continue;
        if (w.rng.next() > SUPPORT.testingTent.detect * dt) continue;
        c.dead = true;
        w.stats.quarantined++;
        w.samples++;
        w.gainAuthority(AUTHORITY.quarantined, 'quarantines');
      }
      return;
    }
    case 'fieldHospital': {
      s.cooldown -= dt;
      if (s.cooldown > 0 || s.store.medicine < 1) return;
      const patient = w.civilians.find((c) => !c.dead && c.incubation >= 0 && Math.hypot(c.x - s.x, c.y - s.y) <= SUPPORT.fieldHospital.radius);
      if (!patient) return;
      patient.incubation = -1;
      s.store.medicine -= 1;
      w.samples++;
      s.cooldown = 1 / SUPPORT.fieldHospital.curesPerSec;
      return;
    }
    case 'requisition':
      if (w.dark < 0.3) w.gain({ supplies: SUPPORT.requisition.suppliesPerSec * dt });
      return;
    case 'foodPoint': {
      const need = SUPPORT.foodPoint.rationsPerSec * dt;
      if (s.store.supplies < need) return;
      s.store.supplies -= need;
      relievePanic(w, SUPPORT.foodPoint.panicReliefPerSec * dt, 'food');
      return;
    }
  }
}
