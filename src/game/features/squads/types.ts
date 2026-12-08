import type { Body, Point } from '../../core/types.ts';
import type { Illness } from '../city/types.ts';
import type { TeamId } from '../measures/types.ts';

export interface Squad extends Body {
  hp: number;
  cooldown: number;
  heading: number;
  /** Where it holds when it has nothing to shoot and no district to hunt. */
  post: Point;
  /** The district it hunts the dead in, if it is a response team. */
  hunt: number | null;
  /** The district whose curfew or quarantine it enforces: sending it anywhere else ends that. */
  patrol: number | null;
  /** When it was sent on what it is doing now: re-routing takes the longest-busy first. */
  sentAt: number;
  path: number[] | null;
  pathAt: number;
  /** When it last planned a path, so hunting replans now and then rather than every tick. */
  plannedAt: number;
  /** On its way to where it was sent: not stopping to fight until it gets there. */
  transit: boolean;
  /** How it travels when sent somewhere: on foot, by car, or by helicopter (straight there). */
  team: TeamId;
  /** A team by car drives this road route there, in the left-hand lane. */
  route: Point[] | null;
  at: number;
  /** Standing down: back to the command post, where it leaves the field. */
  returning: boolean;
  /** A home it was ordered to clear once there, by id. */
  clear: number | null;
  /** A home whose confirmed sick it was sent to take into quarantine, by id. */
  collect: number | null;
  /** The sick it carries to a hospital, the home they came from, and the hospital (shelter id). */
  patients: Illness[];
  /** The rest of that household with them: those carrying it unseen, and the well. */
  carriers: number;
  household: number;
  collectedFrom: number | null;
  ward: number | null;
  /** Its car or helicopter, left standing while the squad is out of it on foot. */
  parked: { x: number; y: number; heading: number } | null;
  /** Directed to a spot: it patrols again once there. */
  walk: boolean;
  /** Sounding a siren where it stands, drawing the dead in to its guns. */
  siren: boolean;
  /** Where it is heading on patrol while its district has no dead to hunt. */
  roam: Point | null;
}

export interface Shot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
}

/** What the army can be given, paid for in funds. */
export type UnlockId = 'escorts' | 'heli' | 'armour' | 'strike' | 'extraSquad' | 'rapid' | 'marksmen' | 'orders' | 'zoning';

/**
 * What a squad does: patrol a district, hunting the dead in it (`hunt`); hold where it stands;
 * sound a siren where it stands; or go back to the command post and leave the field.
 */
export type Behaviour = 'hunt' | 'hold' | 'siren' | 'return';

export interface SquadsState {
  list: Squad[];
  shots: Shot[];
  /** Unlocks taken; `extraSquad` may appear more than once. */
  unlocked: UnlockId[];
  /** Squads lost in the field: the army never gets them back. */
  lost: number;
  /** Wounded squads back at the command post, resting until they are well enough to send again. */
  recovering: number[];
}
