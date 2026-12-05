import type { Sim } from '../sim/sim.ts';
import { esc } from './dom.ts';

/**
 * The paused start of each day: what happened, today's request and the reported outbreaks.
 * It sits over the map without blocking it, so the player can prepare while reading.
 */
export class Briefing {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private shownFor = -1;

  constructor(root: HTMLElement, sim: Sim, onFocus: (x: number, y: number) => void) {
    this.root = root;
    this.sim = sim;
    root.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button) return;
      if (button.dataset.begin !== undefined) sim.begin();
      else if (button.dataset.x) onFocus(Number(button.dataset.x), Number(button.dataset.y));
    });
  }

  /** Brings the briefing to the front of the story drawer. */
  onReveal: () => void = () => {};
  /** Tells the drawer whether there is a briefing to show. */
  onAvailable: (available: boolean) => void = () => {};

  reveal(): void {
    this.onReveal();
  }

  update(): void {
    const w = this.sim.world;
    const preparing = w.status === 'preparing';
    this.onAvailable(preparing);
    if (!preparing || this.shownFor === w.stage) return;
    this.shownFor = w.stage;
    this.onReveal();
    const home = w.hqBuilding?.kind === 'shelter' ? w.shelters[w.hqBuilding.id] : null;
    this.root.innerHTML = `
      <header><span class="kicker">Day ${w.stage + 1}</span><h2>${esc(home?.name ?? 'Home')}</h2></header>
      <div class="body">
        ${w.briefing.map((p) => `<p>${esc(p)}</p>`).join('')}
        ${home ? `<div class="sites"><button data-x="${home.x}" data-y="${home.y}">Your settlement: ${esc(home.name)}</button></div>` : ''}
        <p class="hint">Time is stopped until you begin. Some of the people out there carry the infection without knowing it yet.</p>
      </div>
      <button class="primary" data-begin>Begin the response <kbd>Space</kbd></button>`;
  }
}
