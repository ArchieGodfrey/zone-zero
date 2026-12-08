import type { Point } from '../../core/types.ts';
import type { World } from '../../core/world.ts';
import { MEASURES } from '../measures/config.ts';
import type { TeamId } from '../measures/types.ts';
import { ARMY, SQUADS } from './config.ts';
import { isUnlocked } from './queries.ts';
import type { Squad } from './types.ts';

/** A squad at the command post, sent to hold a spot or to hunt a district. */
export function createSquad(w: World, post: Point, hunt: number | null = null, team: TeamId = 'car'): Squad {
  const s: Squad = {
    id: w.newId(),
    x: w.city.hq.x,
    y: w.city.hq.y,
    dead: false,
    hp: SQUADS.hp * (isUnlocked(w, 'armour') ? ARMY.armourHp : 1),
    cooldown: 0,
    heading: 0,
    post: { ...post },
    hunt,
    patrol: null,
    sentAt: w.t,
    path: null,
    pathAt: 0,
    plannedAt: -Infinity,
    transit: true,
    team,
    clear: null,
    collect: null,
    patients: [],
    carriers: 0,
    household: 0,
    collectedFrom: null,
    ward: null,
    returning: false,
    route: null,
    at: 1,
    parked: null,
    walk: false,
    siren: false,
    roam: null,
  };
  w.squads.list.push(s);
  w.note('squad', `A team is on its way ${MEASURES.teams[team].name.toLowerCase()} ${hunt !== null ? `to ${w.city.districts[hunt].name}` : w.places.describe(post.x, post.y)}`, post, hunt ?? undefined);
  return s;
}

/** A squad for a job: one already out, re-routed, or a new one from the command post. */
export function deploy(w: World, post: Point, hunt: number | null, team: TeamId, using?: Squad): Squad {
  if (!using) return createSquad(w, post, hunt, team);
  Object.assign(using, { post: { ...post }, hunt, patrol: null, clear: null, collect: null, path: null, pathAt: 0, route: null, at: 1, transit: true, returning: false, walk: false, siren: false, roam: null, sentAt: w.t });
  w.note('squad', `A squad has been re-routed ${hunt !== null ? `to ${w.city.districts[hunt].name}` : w.places.describe(post.x, post.y)}`, post, hunt ?? undefined);
  return using;
}

export function squadNear(w: World, p: Point, range: number): Squad | undefined {
  let best: Squad | undefined;
  let bestD = range;
  for (const s of w.squads.list) {
    if (s.dead) continue;
    const d = Math.hypot(s.x - p.x, s.y - p.y);
    if (d <= bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

export function damageSquad(w: World, s: Squad, damage: number): void {
  if (s.dead) return;
  s.hp -= damage;
  if (s.hp > 0) return;
  s.dead = true;
  w.squads.lost++;
  w.say('squad', 'danger', `A squad was overrun ${w.places.describe(s.x, s.y)}: the army has lost it for good`, s);
}
