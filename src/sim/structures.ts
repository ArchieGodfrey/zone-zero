import { fire } from './combat.ts';
import { GUN_NEST, NIGHT, SIREN, STRUCTURES, type StructureKind } from './config.ts';
import type { Structure, World } from './world.ts';

export const STRUCTURE_TEXT: Record<StructureKind, { name: string; effect: string }> = {
  watchtower: { name: 'Watchtower', effect: 'Watches 70 m around it, as well by night as by day' },
  gunNest: { name: 'Gun nest', effect: 'Shoots zombies within 26 m, using your ammo' },
  siren: { name: 'Siren', effect: 'For a minute, draws every zombie within earshot to it' },
  depot: { name: 'Supply depot', effect: 'A forward base: supply runs unload here and crews set out from here' },
};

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
  };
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
    if (s.kind !== 'gunNest') continue;
    s.cooldown -= dt;
    if (s.cooldown > 0 || w.stock.ammo < 1) continue;
    const target = w.zombieHash.nearest(s.x, s.y, GUN_NEST.range, (z) => !z.dead);
    if (!target) continue;
    w.stock.ammo -= 1;
    fire(w, s.x, s.y, target, GUN_NEST.accuracy + w.mods.squadAccuracy - NIGHT.squadAccuracy * w.dark);
    s.cooldown = GUN_NEST.reload;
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

export const activeSirens = (w: World) => w.structures.filter((s) => s.kind === 'siren' && !s.dead);
