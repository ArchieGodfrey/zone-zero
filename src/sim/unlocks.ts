import type { PoiKind } from '../map/types.ts';
import type { EquipmentId, World } from './world.ts';

/** Everything that can be earned during a run. */
export type UnlockId =
  // Structures
  | 'testingTent'
  | 'fieldHospital'
  | 'foodPoint'
  | 'generator'
  | 'noiseTrap'
  | 'fortifiedWall'
  // Units
  | 'militia'
  | 'sniper'
  | 'k9'
  | 'apc'
  | 'heli'
  | 'decoy'
  // Command abilities
  | 'radio'
  | 'fireworks'
  | 'firebreak'
  | 'closeBridge'
  | 'vaccinate'
  | 'curfew'
  // Planning
  | 'patrols'
  | 'corridors'
  | 'contingency'
  | 'fallback'
  | 'sectors'
  // Building actions and passives
  | 'sealHome'
  | 'specialise'
  | 'tipLine'
  | 'thermal'
  | 'watch'
  | 'research';

export type UnlockGroup = 'build' | 'units' | 'command' | 'planning' | 'passive';

/** How an unlock can be earned; anything with several sources unlocks on the first. */
export type UnlockSource =
  | { kind: 'start' }
  | { kind: 'doctrine' }
  | { kind: 'standing'; at: number }
  | { kind: 'building'; poi: PoiKind }
  | { kind: 'equipment'; id: EquipmentId }
  | { kind: 'research' }
  | { kind: 'request' };

export interface Unlock {
  /** Held before this can arrive: what makes the capabilities a tree. */
  requires?: UnlockId[];
  name: string;
  group: UnlockGroup;
  effect: string;
  sources: UnlockSource[];
}

export const UNLOCKS: Record<UnlockId, Unlock> = {
  testingTent: {
    name: 'Testing tent',
    group: 'build',
    effect: 'Screens everyone who walks past and quarantines carriers it catches',
    sources: [{ kind: 'building', poi: 'pharmacy' }, { kind: 'doctrine' }],
  },
  fieldHospital: {
    requires: ['testingTent'],
    name: 'Field hospital',
    group: 'build',
    effect: 'Cures infected people nearby before they turn (1 medicine each)',
    sources: [{ kind: 'building', poi: 'hospital' }, { kind: 'request' }],
  },
  foodPoint: {
    name: 'Food distribution point',
    group: 'build',
    effect: 'Calms the city while it has rations to hand out',
    sources: [{ kind: 'building', poi: 'supermarket' }, { kind: 'building', poi: 'school' }],
  },
  generator: {
    name: 'Floodlit generator',
    group: 'build',
    effect: 'Lights the street around it: full view by night as well as day',
    sources: [{ kind: 'building', poi: 'hardware' }, { kind: 'equipment', id: 'generators' }],
  },
  noiseTrap: {
    name: 'Noise trap',
    group: 'build',
    effect: 'A rattle that sounds for 10 s every minute, drawing zombies to it: put it by a gun nest',
    sources: [{ kind: 'building', poi: 'fire' }, { kind: 'doctrine' }],
  },
  fortifiedWall: {
    name: 'Fortified wall',
    group: 'build',
    effect: 'A barricade with twice the strength, for lines that must hold',
    sources: [{ kind: 'building', poi: 'hardware' }, { kind: 'doctrine' }],
  },
  militia: {
    name: 'Volunteer militia',
    group: 'units',
    effect: 'Cheap, half-trained squads: fewer hits to put down, worse shots',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'community' }],
  },
  sniper: {
    requires: ['militia'],
    name: 'Sniper team',
    group: 'units',
    effect: 'Two marksmen: long range, slow fire. They hold their post',
    sources: [{ kind: 'standing', at: 40 }],
  },
  k9: {
    requires: ['sealHome'],
    name: 'K9 team',
    group: 'units',
    effect: 'Dogs that sniff out carriers in crowds and in homes nearby',
    sources: [{ kind: 'standing', at: 90 }, { kind: 'building', poi: 'police' }],
  },
  apc: {
    requires: ['decoy'],
    name: 'Armoured carrier',
    group: 'units',
    effect: 'Carries a squad, shrugs off attacks and ploughs through zombies',
    sources: [{ kind: 'standing', at: 150 }],
  },
  heli: {
    requires: ['sniper'],
    name: 'Helicopter',
    group: 'units',
    effect: 'Flies straight over everything: drops a squad anywhere, or lifts people off a shelter roof',
    sources: [{ kind: 'standing', at: 220 }],
  },
  decoy: {
    name: 'Decoy car',
    group: 'units',
    effect: 'A car with its siren on: zombies follow it wherever it drives',
    sources: [{ kind: 'building', poi: 'fuel' }, { kind: 'doctrine' }],
  },
  radio: {
    name: 'Radio broadcast',
    group: 'command',
    effect: 'A calm word from the authorities: panic drops sharply',
    sources: [{ kind: 'building', poi: 'community' }, { kind: 'doctrine' }],
  },
  fireworks: {
    requires: ['noiseTrap'],
    name: 'Fireworks',
    group: 'command',
    effect: 'A short, loud lure anywhere on the map. Frightens people too',
    sources: [{ kind: 'equipment', id: 'flares' }, { kind: 'doctrine' }],
  },
  firebreak: {
    name: 'Firebreak',
    group: 'command',
    effect: 'A crew knocks down a house to open a gap or block an alley',
    sources: [{ kind: 'building', poi: 'fire' }],
  },
  closeBridge: {
    requires: ['firebreak'],
    name: 'Close a bridge',
    group: 'command',
    effect: 'Wall off a bridge with fortified barricades in one order',
    sources: [{ kind: 'building', poi: 'fire' }, { kind: 'doctrine' }],
  },
  vaccinate: {
    requires: ['research'],
    name: 'Vaccinate an area',
    group: 'command',
    effect: 'Everyone in the circle becomes immune (20 medicine)',
    sources: [{ kind: 'research' }],
  },
  curfew: {
    requires: ['radio'],
    name: 'Night curfew',
    group: 'command',
    effect: 'After dark everyone goes indoors, and the night frightens people less',
    sources: [{ kind: 'building', poi: 'police' }, { kind: 'doctrine' }],
  },
  patrols: {
    name: 'Patrol routes',
    group: 'planning',
    effect: 'Give a squad a loop of stops to walk, holding each in turn',
    sources: [{ kind: 'start' }],
  },
  corridors: {
    name: 'Evacuation corridors',
    group: 'planning',
    effect: 'Draw a route that buses and vehicles prefer',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'fuel' }],
  },
  contingency: {
    name: 'Contingency plans',
    group: 'planning',
    effect: 'Area orders and sirens that wait until zombies come near',
    sources: [{ kind: 'doctrine' }, { kind: 'request' }],
  },
  fallback: {
    requires: ['fortifiedWall', 'contingency'],
    name: 'Fallback lines',
    group: 'planning',
    effect: 'A barricade line built automatically when zombies approach it',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'fire' }],
  },
  sectors: {
    requires: ['patrols'],
    name: 'Sector command',
    group: 'planning',
    effect: 'Name parts of the city, set their squads’ stance, and watch each one get cleared',
    sources: [{ kind: 'doctrine' }, { kind: 'request' }],
  },
  sealHome: {
    name: 'Seal homes',
    group: 'passive',
    effect: 'Lock down a home with a suspected carrier: lost if they turn, but nothing gets out',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'police' }],
  },
  specialise: {
    name: 'Shelter roles',
    group: 'passive',
    effect: 'Turn a shelter into a barracks, workshop or quarantine ward',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'school' }],
  },
  tipLine: {
    requires: ['watch'],
    name: 'Public tip line',
    group: 'passive',
    effect: 'Calls narrow down unconfirmed reports until they are pinned',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'community' }],
  },
  thermal: {
    requires: ['generator'],
    name: 'Thermal cameras',
    group: 'passive',
    effect: 'Watchtowers spot carriers hiding in homes within their view',
    sources: [{ kind: 'equipment', id: 'thermal' }, { kind: 'standing', at: 120 }],
  },
  watch: {
    name: 'Neighbourhood watch',
    group: 'passive',
    effect: 'Occupied homes keep an eye on their own street',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'community' }],
  },
  research: {
    name: 'Vaccine research',
    group: 'passive',
    effect: 'A staffed hospital works towards a vaccine, using medicine',
    sources: [{ kind: 'building', poi: 'hospital' }],
  },
};

export const UNLOCK_IDS = Object.keys(UNLOCKS) as UnlockId[];

export const isUnlocked = (w: World, id: UnlockId) => w.unlocks.has(id);

export const prerequisitesMet = (w: World, id: UnlockId) => (UNLOCKS[id].requires ?? []).every((r) => w.unlocks.has(r as string));

/** Earnable now: not held or waiting, and what it builds on already held. */
const available = (w: World, id: UnlockId) => !w.unlocks.has(id) && !w.pendingUnlocks.has(id) && prerequisitesMet(w, id);

/** Unlocks the dawn review can offer as doctrine cards: earnable that way, today. */
export const doctrineOptions = (w: World) => UNLOCK_IDS.filter((id) => available(w, id) && UNLOCKS[id].sources.some((s) => s.kind === 'doctrine'));

/** Grants an unlock, or holds it until what it builds on is held. */
export function grant(w: World, id: UnlockId, how: string): void {
  if (w.unlocks.has(id) || w.pendingUnlocks.has(id)) return;
  const u = UNLOCKS[id];
  if (!prerequisitesMet(w, id)) {
    w.pendingUnlocks.set(id, how);
    const missing = (u.requires ?? []).filter((r) => !w.unlocks.has(r)).map((r) => UNLOCKS[r].name);
    w.say('info', 'info', `${u.name} earned (${how}): arrives once you have ${missing.join(' and ')}`);
    return;
  }
  w.unlocks.add(id);
  w.say('unlock', 'good', `Unlocked: ${u.name} (${how})`);
  settle(w, false);
}

/** Hands over everything earned early whose prerequisites are now held, in turn down each chain. */
function settle(w: World, dawn: boolean): void {
  const ready: UnlockId[] = [];
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of [...w.pendingUnlocks.keys()]) {
      if (!prerequisitesMet(w, id)) continue;
      w.pendingUnlocks.delete(id);
      w.unlocks.add(id);
      ready.push(id);
      changed = true;
    }
  }
  if (ready.length === 0) return;
  w.say('unlock', 'good', `${dawn ? 'New at dawn' : 'Now unlocked'}: ${ready.map((id) => UNLOCKS[id].name).join(', ')}`);
}

/** Anything waiting on prerequisites that are now held (used at dawn, after doctrines). */
export function grantPending(w: World): void {
  settle(w, true);
}

/** How many prerequisites deep a capability is: the tree's columns. */
export function depthOf(id: UnlockId): number {
  const req = UNLOCKS[id].requires ?? [];
  return req.length === 0 ? 0 : 1 + Math.max(...req.map(depthOf));
}

/** Grants everything a source of this kind provides. */
function grantFrom(w: World, match: (s: UnlockSource) => boolean, how: string): void {
  for (const id of UNLOCK_IDS) if (UNLOCKS[id].sources.some(match)) grant(w, id, how);
}

export function grantStarting(w: World): void {
  for (const id of UNLOCK_IDS) if (UNLOCKS[id].sources.some((s) => s.kind === 'start')) w.unlocks.add(id);
}

/** What securing a kind of building teaches. */
export const taughtBy = (poi: PoiKind) => UNLOCK_IDS.filter((id) => UNLOCKS[id].sources.some((s) => s.kind === 'building' && s.poi === poi));

/** Securing a building teaches everything that kind of building can. */
export function grantForBuilding(w: World, poi: PoiKind, name: string): void {
  grantFrom(w, (s) => s.kind === 'building' && s.poi === poi, `securing ${name}`);
}

export function grantForEquipment(w: World, id: EquipmentId): void {
  grantFrom(w, (s) => s.kind === 'equipment' && s.id === id, 'new equipment');
}

/** The Minister rewards a met request with one capability still locked, today's if there is one. */
export function grantForRequest(w: World): void {
  const byRequest = UNLOCK_IDS.filter((id) => !w.unlocks.has(id) && !w.pendingUnlocks.has(id) && UNLOCKS[id].sources.some((s) => s.kind === 'request'));
  const today = byRequest.filter((id) => prerequisitesMet(w, id));
  const options = today.length > 0 ? today : byRequest;
  if (options.length > 0) grant(w, w.rng.pick(options), "the Minister's thanks");
}

export function checkStandingTiers(w: World): void {
  for (const id of UNLOCK_IDS) {
    if (w.unlocks.has(id) || w.pendingUnlocks.has(id)) continue;
    const tier = UNLOCKS[id].sources.find((s) => s.kind === 'standing');
    if (tier && tier.kind === 'standing' && w.standingEarned >= tier.at) grant(w, id, `${tier.at} standing with the Army`);
  }
}
