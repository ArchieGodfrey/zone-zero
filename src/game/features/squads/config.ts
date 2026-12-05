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
 * on what the squads can do. Authority still pays to send them.
 */
export const ARMY = {
  startSquads: 3,
  unlocks: {
    heli: { name: 'Helicopters', cost: 12, effect: 'Teams can fly straight to a district, over the rooftops' },
    armour: { name: 'Body armour', cost: 10, effect: 'New squads take twice the punishment' },
    strike: { name: 'Air strike', cost: 15, effect: 'Call a strike on the biggest horde in a district' },
    extraSquad: { name: 'Another squad', cost: 6, effect: 'One more squad in the field at once', step: 4 },
  },
  armourHp: 2,
} as const;
