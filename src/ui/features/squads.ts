import type { Sim } from '../../game/sim.ts';
import { SQUADS } from '../../game/features/squads/config.ts';
import { render } from '../dom.ts';
import type { Selection } from '../shell/selection.ts';

/** The squads panel: who is selected and how they are, and how to order them. */
export class SquadsPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly selection: Selection;

  constructor(root: HTMLElement, sim: Sim, selection: Selection) {
    this.root = root;
    this.sim = sim;
    this.selection = selection;
    root.addEventListener('click', (e) => {
      if (!(e.target as HTMLElement).closest('[data-hunt]')) return;
      const w = sim.world;
      const ids = [...selection.squads];
      const first = w.squads.list.find((s) => ids.includes(s.id));
      const cell = first ? w.grid.cellAt(first.x, first.y) : -1;
      const district = cell >= 0 ? w.city.districtOf[cell] : -1;
      if (district >= 0) sim.apply({ kind: 'hunt', squads: ids, district });
    });
  }

  update(): void {
    const squads = this.sim.world.squads.list.filter((s) => this.selection.squads.has(s.id) && !s.dead);
    this.root.hidden = squads.length === 0;
    if (squads.length === 0) return;
    const hp = squads.reduce((n, s) => n + s.hp, 0) / (squads.length * SQUADS.hp);
    const hunting = squads.filter((s) => s.hunt !== null).length;
    render(
      this.root,
      `<b>${squads.length} squad${squads.length === 1 ? '' : 's'}</b> · health ${Math.round(hp * 100)}%${hunting ? ` · ${hunting} hunting a district` : ''}
      <button data-hunt data-tip="They hunt the dead anywhere in the district they are in">Hunt this district</button>
      <span class="hint">Right-click the map to send them somewhere.</span>`,
    );
  }
}
