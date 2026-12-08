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
  /** Seconds a squad back at the command post rests for each point of health it lost. */
  healSecondsPerHp: 3,
  /** Metres a second a squad patrols at in its vehicle: slower than it races to a call. */
  patrolSpeed: { car: 6, heli: 9 },
  /** How long a shot stays drawn. */
  shotSeconds: 0.15,
} as const;

/**
 * What the army can do is bought with funds, the city's income. The army is finite: a squad
 * lost in the field is gone for good, and it grows by one for each tier of unlocks reached.
 */
export const ARMY = {
  startSquads: 4,
  /** Unlocks in tiers: taking anything in one tier opens the next. */
  tiers: [
    ['escorts', 'armour', 'extraSquad', 'orders'],
    ['rapid', 'heli', 'zoning'],
    ['marksmen', 'strike'],
  ] satisfies UnlockId[][],
  unlocks: {
    escorts: { name: 'Escorts', cost: 150, effect: 'Every scientist goes out with an armed guard: it shoots the dead near them, and gets them out of a break-in alive' },
    armour: { name: 'Body armour', cost: 200, effect: 'New squads take twice the punishment' },
    extraSquad: { name: 'Another squad', cost: 150, effect: 'One more squad for the army; can be taken again', step: 100 },
    orders: { name: 'Standing orders', cost: 200, effect: 'Households confirmed or traced are taken into quarantine without being asked, while a squad is ready' },
    rapid: { name: 'Rapid response', cost: 250, effect: 'Teams by car drive there twice as quick' },
    heli: { name: 'Helicopters', cost: 350, effect: 'Teams can fly straight to a district, over the rooftops' },
    zoning: { name: 'Zoning', cost: 300, effect: 'Order testing, a curfew or a quarantine in every district with known cases at once' },
    marksmen: { name: 'Marksmen', cost: 350, effect: 'Squads hit almost every shot' },
    strike: { name: 'Air strike', cost: 450, effect: 'Call a strike on the biggest horde in a district' },
  },
  armourHp: 2,
  rapidSpeed: 2,
  marksmanAccuracy: 0.95,
} as const;
