import type { Sim } from '../../game/sim.ts';
import type { Squad, Behaviour } from '../../game/features/squads/types.ts';
import type { Placement } from '../shell/placement.ts';

/** What a squad is doing, as one of the four orders it can be given. */
function modeOf(s: Squad): Behaviour | 'direct' {
  if (s.returning) return 'return';
  if (s.walk) return 'direct';
  if (s.siren) return 'siren';
  return s.hunt !== null ? 'hunt' : 'hold';
}

/** The four orders for one squad or several: Direct, Patrol, Siren and Go to HQ. */
export function squadButtons(squads: Squad[], placement: Placement): string {
  const ids = squads.map((s) => s.id).join(',');
  const modes = new Set(squads.map(modeOf));
  const on = (m: string) => (modes.size === 1 && modes.has(m as Behaviour) ? 'active' : '');
  const patrolling = squads.some((s) => s.patrol !== null);
  const directing = placement.armed({ kind: 'direct', squads: squads.map((s) => s.id) });
  return `<button class="mini ${directing || on('direct') ? 'active' : ''}" data-direct="${ids}" data-tip="Click a spot on the map: they walk there, leaving any vehicle, then patrol from there">Direct</button>
    <button class="mini ${on('hunt')}" data-behaviour="hunt" data-squads="${ids}" data-tip="Patrol the district they are in, back in their vehicle, and go for the dead when they come">Patrol</button>
    <button class="mini ${on('siren')}" data-behaviour="siren" data-squads="${ids}" data-tip="Sound a siren where they stand: the dead within earshot come to their guns">Siren</button>
    <button class="mini ${on('return')}" data-behaviour="return" data-squads="${ids}" data-tip="${patrolling ? 'Back to HQ, safe to send elsewhere: the curfew or quarantine they patrol ends' : 'Back to HQ, safe to send elsewhere'}">Go to HQ</button>`;
}

/** Handles a click on one of those orders; true if it was one. */
export function onSquadOrder(sim: Sim, placement: Placement, target: HTMLElement): boolean {
  const direct = target.closest<HTMLElement>('[data-direct]');
  if (direct) {
    placement.arm({ kind: 'direct', squads: direct.dataset.direct!.split(',').map(Number) });
    return true;
  }
  const b = target.closest<HTMLElement>('[data-behaviour][data-squads]');
  if (!b) return false;
  placement.cancel();
  for (const id of b.dataset.squads!.split(',').map(Number)) sim.apply({ kind: 'behaviour', squad: id, mode: b.dataset.behaviour as Behaviour });
  return true;
}
