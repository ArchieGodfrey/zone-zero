import type { World } from '../../core/world.ts';
import { confirmedIn } from '../city/queries.ts';
import type { Home, Shelter } from '../city/types.ts';
import { WARDS } from './config.ts';

export const heldAt = (w: World, s: Shelter): number => w.wards.held[s.id] ?? 0;

/** Chance of an outbreak at a hospital within the next minute, from the patients held there. */
export const outbreakRisk = (w: World, s: Shelter): number => 1 - Math.exp(-outbreakRate(heldAt(w, s)) * 60);

/** Outbreaks a second at a hospital holding `n` patients. */
export const outbreakRate = (n: number): number => WARDS.outbreakPerPatientSquared * n * n;

/** The team on its way to take a home's sick into quarantine, or carrying them. */
export const wardTeamFor = (w: World, h: Home) => w.squads.list.find((s) => !s.dead && (s.collect === h.id || s.collectedFrom === h.id));

/** Whether a home has confirmed sick a team could take into quarantine. */
export const canQuarantine = (h: Home): boolean => !h.breached && confirmedIn(h) > 0;
