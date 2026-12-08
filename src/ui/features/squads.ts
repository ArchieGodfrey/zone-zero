import type { Sim } from '../../game/sim.ts';
import { render } from '../dom.ts';
import type { Placement } from '../shell/placement.ts';
import type { Selection } from '../shell/selection.ts';
import { onSquadOrder, squadButtons } from './orders.ts';

const REFRESH_MS = 200;

/** The squads panel: the four orders the selected squads can be given. Their health shows under each on the map. */
export class SquadsPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private readonly placement: Placement;
  private refreshedAt = 0;
  /** Patrol picked: bring up the districts to choose from. */
  onPatrol: () => void = () => {};

  constructor(root: HTMLElement, sim: Sim, selection: Selection, placement: Placement) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    this.placement = placement;
    root.addEventListener('click', (e) => {
      if (onSquadOrder(sim, placement, e.target as HTMLElement, () => this.onPatrol())) this.refreshedAt = 0;
    });
  }

  update(): void {
    const squads = this.sim.world.squads.list.filter((s) => this.selection.squads.has(s.id) && !s.dead);
    this.root.hidden = squads.length === 0;
    if (squads.length === 0) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    render(
      this.root,
      `<span class="behaviours">${squadButtons(squads, this.placement)}</span>`,
    );
  }
}
