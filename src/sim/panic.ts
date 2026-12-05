import { NIGHT, PANIC, AUTHORITY, WARDS } from './config.ts';
import { wardAt } from './wards.ts';
import { headline } from './narrative.ts';
import type { Point, World } from './world.ts';

export type PanicBand = 'calm' | 'uneasy' | 'panicked' | 'riot';

const BAND_ORDER: PanicBand[] = ['calm', 'uneasy', 'panicked', 'riot'];

export function panicBand(panic: number): PanicBand {
  if (panic >= PANIC.bands.riot) return 'riot';
  if (panic >= PANIC.bands.panicked) return 'panicked';
  if (panic >= PANIC.bands.uneasy) return 'uneasy';
  return 'calm';
}

/** What moves panic, for the panic meter's breakdown. */
export type PanicSource =
  | 'bites'
  | 'sightings'
  | 'breaches'
  | 'homes'
  | 'shelters'
  | 'squads'
  | 'evacuation'
  | 'shelter-order'
  | 'hunger'
  | 'strike'
  | 'stay-order'
  | 'quiet'
  | 'community'
  | 'food'
  | 'radio'
  | 'curfew'
  | 'fireworks';

/** Contributions fade over about this long, so the breakdown shows what's driving panic now. */
const FLOW_WINDOW_S = 60;

function record(w: World, source: PanicSource, amount: number): void {
  w.panicFlow[source] = (w.panicFlow[source] ?? 0) + amount;
}

export function addPanic(w: World, amount: number, source: PanicSource, at?: Point): void {
  if (amount <= 0) return;
  const before = w.panic;
  // A curfew takes much of the fear out of the night.
  const night = NIGHT.panicGain * w.dark * (w.curfew ? 0.3 : 1);
  const gain = amount * w.mods.panicGain * (1 + night);
  // Something that happened somewhere frightens that ward most; the rest of the city hears of it.
  const ward = at ? wardAt(w, at) : undefined;
  if (ward) ward.panic = Math.min(100, ward.panic + gain * WARDS.localPanic);
  w.panic = Math.min(100, w.panic + gain * (ward ? WARDS.cityShareOfLocal : 1));
  record(w, source, w.panic - before);
  w.lastIncidentAt = w.t;
  w.day.peakPanic = Math.max(w.day.peakPanic, w.panic);
  w.stats.peakPanic = Math.max(w.stats.peakPanic, w.panic);
}

export function relievePanic(w: World, amount: number, source: PanicSource): void {
  const before = w.panic;
  w.panic = Math.max(0, w.panic - amount);
  record(w, source, w.panic - before);
}

export function updatePanic(w: World, dt: number, calmingBuildings: number): void {
  const fade = Math.exp(-dt / FLOW_WINDOW_S);
  for (const k of Object.keys(w.panicFlow) as PanicSource[]) w.panicFlow[k] = (w.panicFlow[k] ?? 0) * fade;
  const calm = Math.min(PANIC.maxCommunityCalm, calmingBuildings * PANIC.calmPerCommunity);
  const quiet = w.t - w.lastIncidentAt > PANIC.quietSeconds ? PANIC.decayPerSec : 0;
  relievePanic(w, (PANIC.baseDecayPerSec + quiet) * dt, 'quiet');
  relievePanic(w, calm * dt, 'community');
  const band = panicBand(w.panic);
  const before = w.panicBandSeen;
  if (band === before) return;
  w.panicBandSeen = band;
  const rising = BAND_ORDER.indexOf(band) > BAND_ORDER.indexOf(before);
  if (rising && band !== 'calm') headline(w, band);
  else if (band === 'calm' && BAND_ORDER.indexOf(before) >= BAND_ORDER.indexOf('panicked')) headline(w, 'calm');
}

export function recordBreach(w: World, text: string, at: Point): void {
  w.stats.breaches++;
  w.day.breaches++;
  w.gainAuthority(AUTHORITY.breach, 'breaches');
  addPanic(w, PANIC.breach, 'breaches');
  w.say('breach', 'danger', text, at);
  headline(w, 'breach');
}
