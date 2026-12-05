import type { World } from './world.ts';

export type ObjectiveId = 'calm' | 'shelters' | 'homes' | 'economy' | 'line';
export type ObjectiveStatus = 'on-track' | 'failed';

const CALM_LIMIT = 50;
const EVACUATION_SHARE = 0.15;

const homesAllowed = (w: World) => 3 + 2 * w.stage;
const evacuationAllowed = (w: World) => Math.max(5, Math.floor(w.day.population * EVACUATION_SHARE));

export interface Objective {
  title: string;
  describe: (w: World) => string;
  failed: (w: World) => boolean;
}

/** The Minister's request for the day: a secondary goal judged when the day is secured. */
export const OBJECTIVES: Record<ObjectiveId, Objective> = {
  calm: {
    title: 'Keep calm',
    describe: () => `Don't let panic go above ${CALM_LIMIT} today.`,
    failed: (w) => w.day.peakPanic > CALM_LIMIT,
  },
  shelters: {
    title: 'No shelter lost',
    describe: () => 'Every open shelter must still be authority at the end of the day.',
    failed: (w) => w.day.sheltersOverrun > 0,
  },
  homes: {
    title: 'Protect homes',
    describe: (w) => `Fewer than ${homesAllowed(w)} homes broken into today.`,
    failed: (w) => w.day.homesBreached >= homesAllowed(w),
  },
  economy: {
    title: 'Keep the city running',
    describe: (w) => `Evacuate no more than ${evacuationAllowed(w)} people today.`,
    failed: (w) => w.day.evacuated > evacuationAllowed(w),
  },
  line: {
    title: 'Hold the line',
    describe: () => 'No breaches of the cordon today.',
    failed: (w) => w.day.breaches > 0,
  },
};

export function objectiveStatus(w: World): ObjectiveStatus | null {
  if (!w.objective) return null;
  return OBJECTIVES[w.objective].failed(w) ? 'failed' : 'on-track';
}
