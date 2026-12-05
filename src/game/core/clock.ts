import type { World } from './world.ts';

/** In-game minutes per simulated second. */
export const MINUTES_PER_SECOND = 2;
/** The run starts at this time on day 1. */
export const START_MINUTE = 8 * 60;
const MINUTES_PER_DAY = 24 * 60;

export const elapsedMinutes = (w: World) => w.t * MINUTES_PER_SECOND;
export const minuteOfDay = (w: World) => (START_MINUTE + Math.floor(elapsedMinutes(w))) % MINUTES_PER_DAY;
export const dayIndex = (w: World) => Math.floor((START_MINUTE + elapsedMinutes(w)) / MINUTES_PER_DAY);

/** 0 at midday, 1 in the dead of night, easing through dusk and dawn. */
export function darknessAt(minute: number): number {
  const h = minute / 60;
  if (h >= 7 && h < 19) return 0;
  if (h >= 21 || h < 5) return 1;
  return h >= 19 ? (h - 19) / 2 : 1 - (h - 5) / 2;
}

export function clockText(w: World): string {
  const m = minuteOfDay(w);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** The clock time `seconds` of play from now, with the day when it is not today. */
export function clockIn(w: World, seconds: number): string {
  const total = START_MINUTE + (w.t + seconds) * MINUTES_PER_SECOND;
  const m = Math.floor(total) % MINUTES_PER_DAY;
  const day = Math.floor(total / MINUTES_PER_DAY);
  const hhmm = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return day === dayIndex(w) ? hhmm : `day ${day + 1}, ${hhmm}`;
}
