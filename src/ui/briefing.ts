import type { Sim } from '../sim/sim.ts';

/**
 * The paused start of the run: what is coming and what to do about it.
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
    this.root.innerHTML = `
      <header><span class="kicker">Briefing</span><h2>Day ${w.stage + 1}</h2></header>
      <div class="body">
        <p>The dead are coming. Each night they come out of the fog at the red rings and go for the nearest buildings with people inside; everyone in a building they break into joins them, and each one that reaches the command post costs a life. Survive seven nights.</p>
      </div>
      <button class="primary" data-begin>Begin <kbd>Space</kbd></button>`;
  }
}
