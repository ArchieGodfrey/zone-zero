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
  'first-bite': ['Witnesses describe "frenzied attack" {place}', 'Mystery illness: paramedics attacked {place}'],
  uneasy: ['Panic buying empties shelves across the city', 'Residents demand answers as rumours spread'],
  panicked: ['Roads jammed as residents flee', '"Nobody is telling us anything": fury at government silence'],
  riot: ['Riots reported as order breaks down', 'Looting spreads; Minister appeals for calm'],
  calm: ['Calm returns to city streets', 'Cautious optimism as the cordon holds'],
  'shelter-overrun': ['Tragedy {place}', 'Shelter falls: "We were told we would be safe"'],
  'homes-breached': ['Families attacked in their own homes {place}', '"Stay at home" advice questioned after attacks {place}'],
  evacuation: ['Government orders evacuation {place}', 'Exodus as families are told to leave their homes'],
  'stay-home': ['Minister: "Stay indoors, stay safe"', 'City told to stay at home'],
  'shelter-order': ['Public buildings opened as emergency shelters', 'Residents directed to shelters {place}'],
  starving: ['Food runs out in emergency shelters', 'Hungry families leave shelters'],
  breach: ['Infection reported beyond the cordon', 'Cordon breached: neighbouring towns on alert'],
  'day-secured': ['Cordon holds: inner city declared safe', 'Director praised as outbreak contained'],
  mutation: ['Scientists alarmed as the virus changes', '"It is learning": experts warn of new strain'],
  strike: ['Outrage as air strike kills civilians {place}', 'Military action leaves families grieving {place}'],
  nightfall: ['Night falls on a city holding its breath', 'Curfew in force as darkness falls'],
  relief: ['Army relief column reaches the city', 'Relief at last: troops arrive in force'],
};

// Headlines that must not be lost to the rate limit because they mark a turning point.
const ALWAYS: ReadonlySet<HeadlineKind> = new Set(['day-secured', 'shelter-overrun', 'riot', 'mutation', 'strike', 'relief']);

/** Publishes a newspaper headline, at most one every PANIC.headlineGap seconds. */
/** Headlines about the government's own orders; the rest only report what the player already sees. */
const GOVERNMENT = new Set<HeadlineKind>(['evacuation', 'shelter-order', 'stay-home', 'strike', 'relief']);

export function headline(w: World, kind: HeadlineKind, place = ''): void {
  if (!ALWAYS.has(kind) && w.t - w.lastHeadlineAt < PANIC.headlineGap) return;
  w.lastHeadlineAt = w.t;
  const text = w.rng.pick(HEADLINES[kind]).replace('{place}', place).replace(/\s+$/, '');
  w.say(GOVERNMENT.has(kind) ? 'news' : 'headline', 'news', text);
}

export function briefingFor(places: string[], residents: number, shelters: number, cityKm: number): string[] {
  return [
    `Day 1, dusk. Reports are coming in of people turning violent ${listPlaces(places)}, and the infected are heading this way.`,
    `You are the Director of Civil Contingencies, running the city's response from one district. ${cityKm.toFixed(1)} km of city lies beyond it: ${residents.toLocaleString()} residents and ${shelters} public buildings, all under fog until someone goes to look.`,
    'Get through tonight. Then, by day, explore the districts around you, take them district by district and put out every outbreak, or find a hospital and research a cure.',
  ];
}

function listPlaces(places: string[]): string {
  if (places.length <= 1) return places[0] ?? 'nearby';
  return `${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}`;
}
