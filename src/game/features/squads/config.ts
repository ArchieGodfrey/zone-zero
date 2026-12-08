import type { UnlockId } from './types.ts';

export const SQUADS = {
  hp: 16,
  /** Metres a second. */
  speed: 2.4,
  range: 22,
  accuracy: 0.75,
  /** Seconds between shots. */
  fireSeconds: 0.5,
  /** How often a hunting squad looks again for the nearest zombie, in seconds. */
  replanSeconds: 2,
  /** How long a shot stays drawn. */
  shotSeconds: 0.15,
} as const;

/**
 * The army grows by fighting: every one of the dead put down is a point of field experience, spent
 * on what the squads can do. Authority still pays to send them. The army is finite: a squad lost in
 * the field is gone for good, and it grows by one for each tier of unlocks reached.
 */
export const ARMY = {
  startSquads: 3,
  /** Unlocks in tiers: taking anything in one tier opens the next. */
  tiers: [
    ['escorts', 'armour', 'extraSquad'],
    ['rapid', 'heli'],
    ['marksmen', 'strike'],
  ] satisfies UnlockId[][],
  unlocks: {
    escorts: { name: 'Escorts', cost: 6, effect: 'Every scientist goes out with an armed guard: it shoots the dead near them, and gets them out of a break-in alive' },
    armour: { name: 'Body armour', cost: 8, effect: 'New squads take twice the punishment' },
    extraSquad: { name: 'Another squad', cost: 6, effect: 'One more squad for the army; can be taken again', step: 4 },
    rapid: { name: 'Rapid response', cost: 10, effect: 'Teams by car drive half as fast again' },
    heli: { name: 'Helicopters', cost: 14, effect: 'Teams can fly straight to a district, over the rooftops' },
    marksmen: { name: 'Marksmen', cost: 14, effect: 'Squads hit almost every shot' },
    strike: { name: 'Air strike', cost: 18, effect: 'Call a strike on the biggest horde in a district' },
  },
  armourHp: 2,
  rapidSpeed: 1.5,
  marksmanAccuracy: 0.95,
} as const;
