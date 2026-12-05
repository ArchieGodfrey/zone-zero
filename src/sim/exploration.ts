import { createVehicle, VEHICLE_TEXT } from './vehicles.ts';
import { BLUEPRINT_IDS, depthOf, grantForBlueprint, UNLOCKS } from './unlocks.ts';
import { grantForEquipment } from './unlocks.ts';
import { polygonArea } from '../map/geom.ts';
import { EXPLORE, VISION } from './config.ts';
import { zombieClusters } from './hotspots.ts';
import { openDoor } from './homes.ts';
import { RESOURCES, type Cost } from './types.ts';
import type { EquipmentId, Find, FindKind, World } from './world.ts';

const EQUIPMENT: EquipmentId[] = ['floodlights', 'radios', 'vehicles', 'nightvision', 'thermal', 'flares', 'generators'];

export const EQUIPMENT_TEXT: Record<EquipmentId, { name: string; effect: string }> = {
  floodlights: { name: 'Floodlights', effect: 'shelters can now be floodlit, keeping their full view at night' },
  radios: { name: 'Radios', effect: 'everyone reports further: +30% vision' },
  vehicles: { name: 'Vehicles', effect: 'squads move 40% faster and supply runs carry 50% more' },
  nightvision: { name: 'Night-vision kit', effect: 'squads see and shoot as well at night as by day' },
  thermal: { name: 'Thermal cameras', effect: 'watchtowers spot carriers hiding in homes nearby' },
  flares: { name: 'Flares and fireworks', effect: 'unlocks fireworks: a short, loud lure anywhere' },
  generators: { name: 'Generators', effect: 'unlocks floodlit generators you can build in the street' },
};

/** Hides supplies, survivors, intel and equipment in buildings across the map, seeded. */
export function placeFinds(w: World): void {
  const { grid } = w;
  const km2 = (grid.w * grid.h * 9) / 1e6;
  const n = Math.round(km2 * EXPLORE.findsPerKm2);
  const candidates = w.homes.filter((h) => h.active && Math.hypot(h.x - w.hq.x, h.y - w.hq.y) > 80);
  const maxDistance = Math.hypot(w.map.size, w.map.size) / 2;
  const equipment = [...EQUIPMENT];
  const used = new Set<number>();

  for (let i = 0; i < n && candidates.length > 0; i++) {
    const home = w.rng.pick(candidates);
    if (used.has(home.id) || polygonArea(home.pts) < 60) continue;
    const door = openDoor(w, home.doors);
    if (door < 0) continue;
    used.add(home.id);
    const kind = rollKind(w, equipment.length > 0);
    const far = Math.hypot(home.x - w.hq.x, home.y - w.hq.y) / maxDistance;
    const find: Find = {
      id: w.newId(),
      kind,
      x: home.x,
      y: home.y,
      cell: door,
      homeId: home.id,
      cache: {},
      survivors: 0,
      equipment: null,
      blueprint: null,
      discovered: false,
      collected: false,
    };
    if (kind === 'cache') find.cache = rollCache(w, 1 + far * (EXPLORE.cacheDistanceBonus - 1));
    if (kind === 'survivors') find.survivors = Math.round(w.rng.range(...EXPLORE.survivors) * (1 + far * (EXPLORE.survivorDistanceBonus - 1)));
    if (kind === 'vehicle') find.vehicle = w.rng.pick([...EXPLORE.vehicles]);
    if (kind === 'equipment') find.equipment = equipment.splice(Math.floor(w.rng.next() * equipment.length), 1)[0];
    w.finds.push(find);
  }
  placeBlueprints(w, candidates, used);
}

/**
 * One blueprint for each capability that can be learned that way, hidden in houses: the more a
 * capability builds on, the further out its plans are, so the best of them reward going far.
 */
function placeBlueprints(w: World, homes: World['homes'], used: Set<number>): void {
  const maxDistance = Math.hypot(w.map.size, w.map.size) / 2;
  const distance = (h: World['homes'][number]) => Math.hypot(h.x - w.hq.x, h.y - w.hq.y) / maxDistance;
  for (const id of BLUEPRINT_IDS()) {
    const band = [EXPLORE.blueprintBands[0], EXPLORE.blueprintBands[1], EXPLORE.blueprintBands[2]][Math.min(2, depthOf(id))];
    const pool = homes.filter((h) => !used.has(h.id) && distance(h) >= band[0] && distance(h) <= band[1]);
    if (pool.length === 0) continue;
    const home = w.rng.pick(pool);
    const door = openDoor(w, home.doors);
    if (door < 0) continue;
    used.add(home.id);
    w.finds.push({ id: w.newId(), kind: 'blueprint', x: home.x, y: home.y, cell: door, homeId: home.id, cache: {}, survivors: 0, equipment: null, blueprint: id, discovered: false, collected: false });
  }
}

function rollKind(w: World, equipmentLeft: boolean): FindKind {
  const r = w.rng.next();
  const { cache, survivors, intel, vehicle } = EXPLORE.shares;
  if (r < cache) return 'cache';
  if (r < cache + survivors) return 'survivors';
  if (r < cache + survivors + intel) return 'intel';
  if (r < cache + survivors + intel + vehicle || !equipmentLeft) return 'vehicle';
  return 'equipment';
}

function rollCache(w: World, richness: number): Cost {
  const picks = w.rng.next() < 0.5 ? 1 : 2;
  const cache: Cost = {};
  for (let i = 0; i < picks; i++) {
    const r = w.rng.pick(RESOURCES);
    const amount = Math.round(EXPLORE.cacheBase * richness * (r === 'medicine' ? 0.25 : 1) * w.rng.range(0.7, 1.3));
    cache[r] = (cache[r] ?? 0) + amount;
  }
  return cache;
}

/** Called after each vision update: finds whose building comes into view are discovered. */
export function discoverFinds(w: World): void {
  const scouts = [
    { x: w.hq.x, y: w.hq.y, r: VISION.scoutRadius },
    ...w.squads.filter((s) => !s.dead).map((s) => ({ x: s.x, y: s.y, r: VISION.scoutRadius })),
    ...w.vehicles.filter((v) => !v.dead && v.kind === 'car').map((v) => ({ x: v.x, y: v.y, r: VISION.scoutRadius })),
    ...w.reveals.map((r) => ({ x: r.x, y: r.y, r: r.radius })),
  ];
  for (const f of w.finds) {
    if (f.discovered || !scouts.some((s) => Math.hypot(s.x - f.x, s.y - f.y) <= s.r)) continue;
    f.discovered = true;
    const where = w.places.describe(f.x, f.y);
    switch (f.kind) {
      case 'cache':
        w.say('find', 'good', `Scouts spotted abandoned supplies ${where}. Send a squad to collect them.`, f);
        break;
      case 'equipment':
        w.say('find', 'good', `Scouts spotted ${EQUIPMENT_TEXT[f.equipment ?? 'radios'].name.toLowerCase()} ${where}. Send a squad to collect it.`, f);
        break;
      case 'vehicle':
        w.say('find', 'good', `Scouts spotted ${f.vehicle === 'bus' ? 'a bus' : f.vehicle === 'lorry' ? 'a lorry' : f.vehicle === 'van' ? 'a van' : 'a car'} that might still run ${where}. Send a squad to get it going.`, f);
        break;
      case 'blueprint':
        w.say('find', 'good', `Scouts spotted plans for ${f.blueprint ? UNLOCKS[f.blueprint].name.toLowerCase() : 'something'} ${where}. Send a squad to collect them.`, f);
        break;
      case 'survivors': {
        const home = w.homes[f.homeId];
        if (!home.breached) {
          home.residents += f.survivors;
          w.stats.survivorsFound += f.survivors;
          w.say('find', 'good', `${f.survivors} survivors found holed up ${where}`, f);
        }
        f.collected = true;
        break;
      }
      case 'intel':
        revealHiddenHorde(w, f);
        f.collected = true;
        break;
    }
  }
}

/** Squads collect discovered caches and equipment they pass close to. */
export function collectFinds(w: World): void {
  for (const f of w.finds) {
    if (!f.discovered || f.collected) continue;
    const cx = w.grid.centreX(f.cell);
    const cy = w.grid.centreY(f.cell);
    const near = (p: { x: number; y: number; dead: boolean }) => !p.dead && Math.hypot(p.x - cx, p.y - cy) <= EXPLORE.collectRadius;
    if (!w.squads.some(near) && !w.vehicles.some((v) => v.kind === 'car' && near(v))) continue;
    f.collected = true;
    w.stats.findsCollected++;
    if (f.kind === 'cache') {
      w.gain(f.cache);
      for (const r of RESOURCES) w.stats.gathered[r] += f.cache[r] ?? 0;
      const what = RESOURCES.filter((r) => f.cache[r]).map((r) => `${f.cache[r]} ${r}`).join(' and ');
      w.say('find', 'good', `Recovered ${what}`, f);
    } else if (f.equipment) {
      unlockEquipment(w, f.equipment);
    } else if (f.blueprint) {
      grantForBlueprint(w, f.blueprint);
    } else if (f.vehicle) {
      createVehicle(w, f.vehicle, { x: cx, y: cy });
      w.say('find', 'good', `${VEHICLE_TEXT[f.vehicle].name} recovered and running`, f);
    }
  }
}

export function unlockEquipment(w: World, id: EquipmentId): void {
  if (w.equipment.has(id)) return;
  w.equipment.add(id);
  grantForEquipment(w, id);
  if (id === 'radios') w.mods.vision *= 1.3;
  if (id === 'vehicles') {
    w.mods.squadSpeed *= 1.4;
    w.mods.carry *= 1.5;
  }
  w.say('find', 'good', `Equipment recovered: ${EQUIPMENT_TEXT[id].name}. ${capitalise(EQUIPMENT_TEXT[id].effect)}.`);
}

function revealHiddenHorde(w: World, f: Find): void {
  const hidden = zombieClusters(w)
    .filter((c) => !w.visible[w.grid.cellAt(c.x, c.y)])
    .sort((a, b) => b.count - a.count)[0];
  if (!hidden) {
    w.say('find', 'info', `Intel ${w.places.describe(f.x, f.y)}: no unseen gatherings of the infected are known.`, f);
    return;
  }
  w.reveals.push({ x: hidden.x, y: hidden.y, radius: EXPLORE.intelRevealRadius, until: w.t + EXPLORE.intelRevealSeconds });
  w.say('find', 'warn', `Intel: about ${hidden.count} infected are gathering ${w.places.describe(hidden.x, hidden.y)}`, hidden);
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
