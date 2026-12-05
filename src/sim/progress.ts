import { CURE } from './config.ts';
import { headcount } from './shelters.ts';
import { checkAuthorityTiers, grant, isUnlocked } from './unlocks.ts';
import type { World } from './world.ts';

const STEP_S = 1;
const RESEARCH_FULL_STAFF = 20;
const RESEARCH_MEDICINE_PER_S = 0.03;
/** Every tip narrows an unconfirmed report: it shrinks by this share and moves towards the truth. */
const TIP_EVERY_S = 20;
const TIP_SHRINK = 0.85;
const TIP_PIN_RADIUS_M = 60;

/**
 * The slow-moving systems that open up the player's options: securing buildings, hospital
 * research, authority tiers and (with a tip line) unconfirmed reports narrowing down.
 */
export function updateProgress(w: World, dt: number): void {
  w.progressTimer -= dt;
  if (w.progressTimer > 0) return;
  w.progressTimer = STEP_S;
  checkAuthorityTiers(w);
  research(w);
  if (isUnlocked(w, 'tipLine') && Math.floor(w.t) % TIP_EVERY_S === 0) narrowReports(w);
}

function research(w: World): void {
  if (!isUnlocked(w, 'research') || w.vaccineResearch >= researchCap(w)) return;
  const staff = w.shelters
    .filter((s) => s.kind === 'hospital' && s.secured && !s.overrun)
    .reduce((n, s) => n + headcount(s), 0);
  if (staff === 0 || w.stock.medicine < RESEARCH_MEDICINE_PER_S * STEP_S) return;
  w.stock.medicine -= RESEARCH_MEDICINE_PER_S * STEP_S;
  const before = w.vaccineResearch;
  w.vaccineResearch = Math.min(researchCap(w), before + ((STEP_S * w.mods.research) / CURE.researchSeconds) * Math.min(1, staff / RESEARCH_FULL_STAFF));
  if (w.vaccineResearch >= CURE.vaccineAt) grant(w, 'vaccinate', 'vaccine research');
  if (before < 1 && w.vaccineResearch >= 1) w.say('secured', 'good', 'The cure is ready: release it from the hospital to end the outbreak');
}

/** How far research can get with the samples gathered so far. */
/** Samples the cure needs: fewer with the public health programme. */
export const samplesNeeded = (w: World) => CURE.samplesNeeded - w.mods.samplesSaved;
export const researchCap = (w: World) => Math.min(1, w.samples / samplesNeeded(w));

/** What's holding research up right now, or null when it is moving. */
export function researchBlocker(w: World): string | null {
  if (!isUnlocked(w, 'research')) return 'Secure a hospital to start research';
  if (w.vaccineResearch >= 1) return null;
  const hospitals = w.shelters.filter((s) => s.kind === 'hospital' && s.secured && !s.overrun);
  if (hospitals.length === 0) return 'Secure a hospital to carry on the research';
  if (!hospitals.some((s) => headcount(s) > 0)) return 'The secured hospital needs people inside to staff it';
  if (w.vaccineResearch >= researchCap(w)) return `Needs more samples (${w.samples} / ${samplesNeeded(w)}): quarantine carriers or put zombies down`;
  if (w.stock.medicine < RESEARCH_MEDICINE_PER_S) return 'Out of medicine';
  return null;
}

function narrowReports(w: World): void {
  for (const o of w.outbreaks) {
    if (o.contained || o.precise) continue;
    o.radius = Math.max(TIP_PIN_RADIUS_M, o.radius * TIP_SHRINK);
    o.x += (o.trueX - o.x) * (1 - TIP_SHRINK);
    o.y += (o.trueY - o.y) * (1 - TIP_SHRINK);
    if (o.radius <= TIP_PIN_RADIUS_M) {
      o.precise = true;
      o.x = o.trueX;
      o.y = o.trueY;
      o.place = w.places.describe(o.x, o.y);
      w.say('outbreak', 'warn', `Tip-offs have pinned down the outbreak ${o.place}`, o);
    }
  }
}
