import { PERKS, type PerkId } from '../sim/perks.ts';
import type { Sim } from '../sim/sim.ts';
import { esc } from './dom.ts';

/** The dawn review's commendation: offered without pausing, taken whenever the player likes. */
export class CommendationPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private shown = '';

  constructor(root: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
    root.addEventListener('pointerdown', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (button?.dataset.perk) sim.choosePerk(button.dataset.perk as PerkId);
    });
  }

  update(): void {
    const choices = this.sim.world.perkChoices;
    const key = choices.join(',');
    this.root.hidden = choices.length === 0;
    if (key === this.shown) return;
    this.shown = key;
    this.root.innerHTML = `
      <span class="kicker">Dawn review · commendation</span>
      ${choices.map((id) => `<button data-perk="${id}"><b>${esc(PERKS[id].name)}</b><span>${esc(PERKS[id].description)}</span></button>`).join('')}`;
  }
}
