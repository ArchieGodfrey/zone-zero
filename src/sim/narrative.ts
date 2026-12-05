import { PANIC } from './config.ts';
import type { World } from './world.ts';

export type HeadlineKind =
  | 'first-bite'
  | 'uneasy'
  | 'panicked'
  | 'riot'
  | 'calm'
  | 'shelter-overrun'
  | 'homes-breached'
  | 'evacuation'
  | 'stay-home'
  | 'shelter-order'
  | 'starving'
  | 'breach'
  | 'day-secured'
  | 'mutation'
  | 'strike'
  | 'nightfall'
  | 'relief';

const HEADLINES: Record<HeadlineKind, string[]> = {
  'first-bite': ['Someone was bitten {place}', 'Screams heard {place}'],
  uneasy: ['People are whispering about how long the food will last', 'Nobody is sleeping well'],
  panicked: ['Arguments at the doors: some want to run', '"We should never have opened the doors"'],
  riot: ['Fights break out over the stores', 'People are taking what they can and leaving'],
  calm: ['Things are quieter; people are talking again', 'Someone has started a garden on the roof'],
  'shelter-overrun': ['We lost them {place}', '{place}: nobody came out'],
  'homes-breached': ['They got into the houses {place}', 'Doors broken in {place}'],
  evacuation: ['A busload got out {place}', 'Families leave the city {place}'],
  'stay-home': ['Word goes round: keep your doors shut', 'Everyone indoors'],
  'shelter-order': ['Survivors told to come to us {place}', 'Our doors are open {place}'],
  starving: ['Plates are empty', 'People are leaving to find food'],
  breach: ['Something slipped out of the city', 'They are spreading beyond the streets'],
  'day-secured': ['The streets are ours again', 'For the first time in weeks, nobody keeps watch'],
  mutation: ['They are different now', '"They are learning": the dead have changed'],
  strike: ['An explosion shakes the city {place}', 'Smoke rises {place}'],
  nightfall: ['Night falls; the fires are lit', 'Doors barred for the night'],
  relief: ['Engines overhead', 'Help has come'],
};

// Headlines that must not be lost to the rate limit because they mark a turning point.
const ALWAYS: ReadonlySet<HeadlineKind> = new Set(['day-secured', 'shelter-overrun', 'riot', 'mutation']);

/** Says something the survivors are saying, at most one every PANIC.headlineGap seconds. */
export function headline(w: World, kind: HeadlineKind, place = ''): void {
  if (!ALWAYS.has(kind) && w.t - w.lastHeadlineAt < PANIC.headlineGap) return;
  w.lastHeadlineAt = w.t;
  const text = w.rng.pick(HEADLINES[kind]).replace('{place}', place).replace(/\s+$/, '');
  w.say('headline', 'news', text);
}

export function briefingFor(settlement: string, people: number, cityKm: number): string[] {
  return [
    `It has been a week since the city fell. Thirty of you have held ${settlement} since, behind barricaded doors.`,
    `Outside is ${cityKm.toFixed(1)} km of streets nobody has walked in days. Somewhere out there are others still hiding, food on shelves, buildings worth taking back, and the dead. ${people > 0 ? 'Nobody knows how many of each.' : ''}`,
    'Send your squad out. Find people and bring them in, clear buildings and make them yours. Somewhere there is a radio mast that could reach the outside, and a hospital that could make a cure.',
  ];
}
