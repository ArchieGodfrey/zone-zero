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

/** The day an unlock can first arrive; anything earned sooner waits for that dawn. */
export type Tier = 1 | 2 | 3;

export interface Unlock {
  tier: Tier;
  /** Held before this can arrive: what makes the capabilities a tree. */
  requires?: UnlockId[];
  name: string;
  group: UnlockGroup;
  effect: string;
  sources: UnlockSource[];
}

export const UNLOCKS: Record<UnlockId, Unlock> = {
  testingTent: {
    tier: 1,
    name: 'Testing tent',
    group: 'build',
    effect: 'Screens everyone who walks past and quarantines carriers it catches',
    sources: [{ kind: 'building', poi: 'pharmacy' }, { kind: 'doctrine' }],
  },
  fieldHospital: {
    requires: ['testingTent'],
    tier: 2,
    name: 'Field hospital',
    group: 'build',
    effect: 'Cures infected people nearby before they turn (1 medicine each)',
    sources: [{ kind: 'building', poi: 'hospital' }, { kind: 'request' }],
  },
  foodPoint: {
    tier: 1,
    name: 'Food distribution point',
    group: 'build',
    effect: 'Calms the city while it has rations to hand out',
    sources: [{ kind: 'building', poi: 'supermarket' }, { kind: 'building', poi: 'school' }],
  },
  generator: {
    tier: 1,
    name: 'Floodlit generator',
    group: 'build',
    effect: 'Lights the street around it: full view by night as well as day',
    sources: [{ kind: 'building', poi: 'hardware' }, { kind: 'equipment', id: 'generators' }],
  },
  noiseTrap: {
    tier: 1,
    name: 'Noise trap',
    group: 'build',
    effect: 'A rattle that sounds for 10 s every minute, drawing zombies to it: put it by a gun nest',
    sources: [{ kind: 'building', poi: 'fire' }, { kind: 'doctrine' }],
  },
  fortifiedWall: {
    tier: 1,
    name: 'Fortified wall',
    group: 'build',
    effect: 'A barricade with twice the strength, for lines that must hold',
    sources: [{ kind: 'building', poi: 'hardware' }, { kind: 'doctrine' }],
  },
  militia: {
    tier: 1,
    name: 'Volunteer militia',
    group: 'units',
    effect: 'Cheap, half-trained squads: fewer hits to put down, worse shots',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'community' }],
  },
  sniper: {
    requires: ['militia'],
    tier: 2,
    name: 'Sniper team',
    group: 'units',
    effect: 'Two marksmen: long range, slow fire. They hold their post',
    sources: [{ kind: 'standing', at: 40 }],
  },
  k9: {
    requires: ['sealHome'],
    tier: 2,
    name: 'K9 team',
    group: 'units',
    effect: 'Dogs that sniff out carriers in crowds and in homes nearby',
    sources: [{ kind: 'standing', at: 90 }, { kind: 'building', poi: 'police' }],
  },
  apc: {
    requires: ['decoy'],
    tier: 3,
    name: 'Armoured carrier',
    group: 'units',
    effect: 'Carries a squad, shrugs off attacks and ploughs through zombies',
    sources: [{ kind: 'standing', at: 150 }],
  },
  heli: {
    requires: ['sniper'],
    tier: 3,
    name: 'Helicopter',
    group: 'units',
    effect: 'Flies straight over everything: drops a squad anywhere, or lifts people off a shelter roof',
    sources: [{ kind: 'standing', at: 220 }],
  },
  decoy: {
    tier: 1,
    name: 'Decoy car',
    group: 'units',
    effect: 'A car with its siren on: zombies follow it wherever it drives',
    sources: [{ kind: 'building', poi: 'fuel' }, { kind: 'doctrine' }],
  },
  radio: {
    tier: 1,
    name: 'Radio broadcast',
    group: 'command',
    effect: 'A calm word from the authorities: panic drops sharply',
    sources: [{ kind: 'building', poi: 'community' }, { kind: 'doctrine' }],
  },
  fireworks: {
    requires: ['noiseTrap'],
    tier: 2,
    name: 'Fireworks',
    group: 'command',
    effect: 'A short, loud lure anywhere on the map. Frightens people too',
    sources: [{ kind: 'equipment', id: 'flares' }, { kind: 'doctrine' }],
  },
  firebreak: {
    tier: 2,
    name: 'Firebreak',
    group: 'command',
    effect: 'A crew knocks down a house to open a gap or block an alley',
    sources: [{ kind: 'building', poi: 'fire' }],
  },
  closeBridge: {
    requires: ['firebreak'],
    tier: 2,
    name: 'Close a bridge',
    group: 'command',
    effect: 'Wall off a bridge with fortified barricades in one order',
    sources: [{ kind: 'building', poi: 'fire' }, { kind: 'doctrine' }],
  },
  vaccinate: {
    requires: ['research'],
    tier: 3,
    name: 'Vaccinate an area',
    group: 'command',
    effect: 'Everyone in the circle becomes immune (20 medicine)',
    sources: [{ kind: 'research' }],
  },
  curfew: {
    requires: ['radio'],
    tier: 1,
    name: 'Night curfew',
    group: 'command',
    effect: 'After dark everyone goes indoors, and the night frightens people less',
    sources: [{ kind: 'building', poi: 'police' }, { kind: 'doctrine' }],
  },
  patrols: {
    tier: 2,
    name: 'Patrol routes',
    group: 'planning',
    effect: 'Give a squad a loop of stops to walk, holding each in turn',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'police' }],
  },
  corridors: {
    tier: 2,
    name: 'Evacuation corridors',
    group: 'planning',
    effect: 'Draw a route that buses and vehicles prefer',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'fuel' }],
  },
  contingency: {
    tier: 2,
    name: 'Contingency plans',
    group: 'planning',
    effect: 'Area orders and sirens that wait until zombies come near',
    sources: [{ kind: 'doctrine' }, { kind: 'request' }],
  },
  fallback: {
    requires: ['fortifiedWall', 'contingency'],
    tier: 2,
    name: 'Fallback lines',
    group: 'planning',
    effect: 'A barricade line built automatically when zombies approach it',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'fire' }],
  },
  sectors: {
    requires: ['patrols'],
    tier: 2,
    name: 'Sector command',
    group: 'planning',
    effect: 'Name parts of the city, set their squads’ stance, and watch each one get cleared',
    sources: [{ kind: 'doctrine' }, { kind: 'request' }],
  },
  sealHome: {
    tier: 1,
    name: 'Seal homes',
    group: 'passive',
    effect: 'Lock down a home with a suspected carrier: lost if they turn, but nothing gets out',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'police' }],
  },
  specialise: {
    tier: 2,
    name: 'Shelter roles',
    group: 'passive',
    effect: 'Turn a shelter into a barracks, workshop or quarantine ward',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'school' }],
  },
  tipLine: {
    requires: ['watch'],
    tier: 1,
    name: 'Public tip line',
    group: 'passive',
    effect: 'Calls narrow down unconfirmed reports until they are pinned',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'community' }],
  },
  thermal: {
    requires: ['generator'],
    tier: 2,
    name: 'Thermal cameras',
    group: 'passive',
    effect: 'Watchtowers spot carriers hiding in homes within their view',
    sources: [{ kind: 'equipment', id: 'thermal' }, { kind: 'standing', at: 120 }],
  },
  watch: {
    tier: 1,
    name: 'Neighbourhood watch',
    group: 'passive',
    effect: 'Occupied homes keep an eye on their own street',
    sources: [{ kind: 'doctrine' }, { kind: 'building', poi: 'community' }],
  },
  research: {
    tier: 2,
    name: 'Vaccine research',
    group: 'passive',
    effect: 'A staffed hospital works towards a vaccine, using medicine',
    sources: [{ kind: 'building', poi: 'hospital' }],
  },
};

export const UNLOCK_IDS = Object.keys(UNLOCKS) as UnlockId[];

export const isUnlocked = (w: World, id: UnlockId) => w.unlocks.has(id);

/** The highest tier that can be handed out today: one more each dawn. */
export const openTier = (w: World): Tier => Math.min(3, w.stage + 1) as Tier;

export const prerequisitesMet = (w: World, id: UnlockId) => (UNLOCKS[id].requires ?? []).every((r) => w.unlocks.has(r as string));

/** Earnable now: not held or waiting, its tier open and what it builds on already held. */
const available = (w: World, id: UnlockId) => !w.unlocks.has(id) && !w.pendingUnlocks.has(id) && UNLOCKS[id].tier <= openTier(w) && prerequisitesMet(w, id);

/** Unlocks the dawn review can offer as doctrine cards: earnable that way, today. */
export const doctrineOptions = (w: World) => UNLOCK_IDS.filter((id) => available(w, id) && UNLOCKS[id].sources.some((s) => s.kind === 'doctrine'));

/**
 * Grants an unlock, or holds it for the dawn its tier opens: the first day stays simple however
 * quickly the player earns things, and every dawn brings something new.
 */
export function grant(w: World, id: UnlockId, how: string): void {
  if (w.unlocks.has(id) || w.pendingUnlocks.has(id)) return;
  const u = UNLOCKS[id];
  if (u.tier > openTier(w) || !prerequisitesMet(w, id)) {
    w.pendingUnlocks.set(id, how);
    const missing = (u.requires ?? []).filter((r) => !w.unlocks.has(r)).map((r) => UNLOCKS[r].name);
    const wait = u.tier > openTier(w) ? `ready at dawn on day ${u.tier}` : `arrives once you have ${missing.join(' and ')}`;
    w.say('info', 'info', `${u.name} earned (${how}): ${wait}`);
    return;
  }
  w.unlocks.add(id);
  w.say('unlock', 'good', `Unlocked: ${u.name} (${how})`);
  settle(w, false);
}

/**
 * Hands over everything earned early that can now arrive: its day has come and what it builds on
 * is held. Run at dawn (one combined message) and after every unlock (chains arrive in turn).
 */
function settle(w: World, dawn: boolean): void {
  const ready: UnlockId[] = [];
  for (let changed = true; changed; ) {
    changed = false;
    for (const id of [...w.pendingUnlocks.keys()]) {
      if (UNLOCKS[id].tier > openTier(w) || !prerequisitesMet(w, id)) continue;
      w.pendingUnlocks.delete(id);
      w.unlocks.add(id);
      ready.push(id);
      changed = true;
    }
  }
  if (ready.length === 0) return;
  w.say('unlock', 'good', `${dawn ? 'New at dawn' : 'Now unlocked'}: ${ready.map((id) => UNLOCKS[id].name).join(', ')}`);
}

/** At dawn: everything earned early whose day has now come arrives together. */
export function grantPending(w: World): void {
  settle(w, true);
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
  const today = byRequest.filter((id) => UNLOCKS[id].tier <= openTier(w) && prerequisitesMet(w, id));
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
