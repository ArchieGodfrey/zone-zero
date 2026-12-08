import type { Sim } from '../../game/sim.ts';
import { SQUADS } from '../../game/features/squads/config.ts';
import { render } from '../dom.ts';
import type { Placement } from '../shell/placement.ts';
import type { Selection } from '../shell/selection.ts';
import { onSquadOrder, squadButtons } from './orders.ts';

const REFRESH_MS = 200;

/** The squads panel: who is selected and how they are, and the four orders they can be given. */
export class SquadsPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private readonly placement: Placement;
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim, selection: Selection, placement: Placement) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    this.placement = placement;
    root.addEventListener('click', (e) => {
      if (onSquadOrder(sim, placement, e.target as HTMLElement)) this.refreshedAt = 0;
    });
  }

  update(): void {
    const squads = this.sim.world.squads.list.filter((s) => this.selection.squads.has(s.id) && !s.dead);
    this.root.hidden = squads.length === 0;
    if (squads.length === 0) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const hp = squads.reduce((n, s) => n + s.hp, 0) / (squads.length * SQUADS.hp);
    render(
      this.root,
      `<b>${squads.length} squad${squads.length === 1 ? '' : 's'}</b> · health ${Math.round(hp * 100)}%
      <span class="behaviours">${squadButtons(squads, this.placement)}</span>`,
    );
  }
}
