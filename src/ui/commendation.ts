import { isDoctrine, PERKS, type Choice } from '../sim/perks.ts';
import { UNLOCKS, type UnlockGroup, type UnlockId } from '../sim/unlocks.ts';

const GROUP_LABEL: Record<UnlockGroup, string> = { build: 'build', units: 'units', command: 'command', planning: 'planning', passive: 'standing order' };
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
      if (button?.dataset.perk) sim.choosePerk(button.dataset.perk as Choice);
    });
  }

  update(): void {
    const choices = this.sim.world.perkChoices;
    const key = choices.join(',');
    this.root.hidden = choices.length === 0;
    if (key === this.shown) return;
    this.shown = key;
    // Doctrines add a capability for the rest of the run; commendations are one-off boosts.
    const card = (c: Choice) => {
      if (isDoctrine(c)) {
        const u = UNLOCKS[c.slice('doctrine:'.length) as UnlockId];
        return `<button data-perk="${c}" class="doctrine"><small>Doctrine · ${GROUP_LABEL[u.group]}</small><b>${esc(u.name)}</b><span>${esc(u.effect)}</span></button>`;
      }
      return `<button data-perk="${c}"><small>Commendation</small><b>${esc(PERKS[c].name)}</b><span>${esc(PERKS[c].description)}</span></button>`;
    };
    this.root.innerHTML = `<span class="kicker">Dawn review · choose one</span>${choices.map(card).join('')}`;
  }
}
