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
  const enforcing = squads.some((s) => s.patrol !== null);
  const directing = placement.armed({ kind: 'direct', squads: squads.map((s) => s.id) });
  const patrolling = placement.armed({ kind: 'patrol', squads: squads.map((s) => s.id) });
  return `<button class="mini ${directing || on('direct') ? 'active' : ''}" data-direct="${ids}" data-tip="Click a spot on the map: they go there as they are, then patrol from there">Direct</button>
    <button class="mini ${patrolling ? 'active' : ''}" data-patrol="${ids}" data-tip="Then pick a district, on the map or in the Army tab: they patrol it in their vehicle, going for the dead when they come">Patrol…</button>
    <button class="mini ${on('siren')}" data-behaviour="siren" data-squads="${ids}" data-tip="Sound a siren where they stand: the dead within earshot come to their guns">Siren</button>
    <button class="mini ${on('return')}" data-behaviour="return" data-squads="${ids}" data-tip="${enforcing ? 'Back to HQ, safe to send elsewhere: the curfew or quarantine they patrol ends' : 'Back to HQ, safe to send elsewhere'}">Go to HQ</button>`;
}

/** Handles a click on one of those orders; true if it was one. Patrol calls `onPatrol` too, to bring up the districts to pick from. */
export function onSquadOrder(sim: Sim, placement: Placement, target: HTMLElement, onPatrol: () => void = () => {}): boolean {
  const patrol = target.closest<HTMLElement>('[data-patrol]');
  if (patrol) {
    placement.arm({ kind: 'patrol', squads: patrol.dataset.patrol!.split(',').map(Number) });
    onPatrol();
    return true;
  }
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
