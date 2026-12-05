import { CLOCK, NIGHT } from './config.ts';
import type { World } from './world.ts';

const MINUTES_PER_DAY = 24 * 60;

export type Phase = 'day' | 'dusk' | 'night' | 'dawn';

/** In-game minutes since the run began at 06:00 on day 1. */
export const elapsedMinutes = (w: World) => w.t * CLOCK.minutesPerSecond;

export const minuteOfDay = (w: World) => (CLOCK.startMinute + Math.floor(elapsedMinutes(w))) % MINUTES_PER_DAY;

/** Zero-based day index: each day runs from 06:00 to 06:00. */
export const dayIndex = (w: World) => Math.floor(elapsedMinutes(w) / MINUTES_PER_DAY);

/** 1 in daylight, 0 at night, easing through dusk and dawn. */
export function lightAt(minute: number): number {
  if (minute >= CLOCK.dayStart && minute < CLOCK.duskStart) return 1;
  if (minute >= CLOCK.duskStart && minute < CLOCK.nightStart) {
    return 1 - (minute - CLOCK.duskStart) / (CLOCK.nightStart - CLOCK.duskStart);
  }
  if (minute >= CLOCK.dawnStart && minute < CLOCK.dayStart) {
    return (minute - CLOCK.dawnStart) / (CLOCK.dayStart - CLOCK.dawnStart);
  }
  return 0;
}

export function phaseAt(minute: number): Phase {
  if (minute >= CLOCK.dayStart && minute < CLOCK.duskStart) return 'day';
  if (minute >= CLOCK.duskStart && minute < CLOCK.nightStart) return 'dusk';
  if (minute >= CLOCK.dawnStart && minute < CLOCK.dayStart) return 'dawn';
  return 'night';
}

/** The time of day at some minutes into the run, as HH:MM. */
export function clockAt(minutes: number): string {
  const m = (CLOCK.startMinute + Math.floor(minutes)) % MINUTES_PER_DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function clockText(w: World): string {
  const m = minuteOfDay(w);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function updateDarkness(w: World): void {
  w.dark = 1 - lightAt(minuteOfDay(w));
}

/** Multiplier on night penalties; the nightborn mutation doubles them. */
export const nightStrength = (w: World) => w.dark * (w.mutations.includes('nightborn') ? 2 : 1);

export const zombieSpeedFactor = (w: World) => 1 + NIGHT.zombieSpeed * nightStrength(w);
export const zombieAttackFactor = (w: World) => Math.max(0.3, 1 - NIGHT.zombieAttack * nightStrength(w));
export const civilianWalkFactor = (w: World) => 1 + NIGHT.civilianDayBoost * (1 - w.dark) - NIGHT.civilianSlow * w.dark;
