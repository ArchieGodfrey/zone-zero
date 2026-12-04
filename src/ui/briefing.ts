import { OBJECTIVE_REWARD } from '../sim/config.ts';
import { OBJECTIVES } from '../sim/objectives.ts';
import type { Sim } from '../sim/sim.ts';
import { costHtml, esc } from './dom.ts';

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
      else if (button.dataset.collapse !== undefined) root.classList.toggle('collapsed');
    });
  }

  reveal(): void {
    this.root.classList.remove('collapsed');
  }

  /** `makeRoom`: the inspector wants the top-right corner, so the briefing steps aside until it closes. */
  update(makeRoom = false): void {
    const w = this.sim.world;
    const preparing = w.status === 'preparing';
    this.root.hidden = !preparing || makeRoom;
    if (!preparing || this.shownFor === w.stage) return;
    this.shownFor = w.stage;
    this.root.classList.remove('collapsed');
    const objective = w.objective ? OBJECTIVES[w.objective] : null;
    const sites = w.outbreaks.slice(-(w.stage + 1));
    this.root.innerHTML = `
      <header><span class="kicker">Civil Contingencies · Briefing</span><h2>Day ${w.stage + 1}</h2>
        <button class="link" data-collapse title="Hide or show the briefing">▾</button></header>
      <div class="body">
        ${w.briefing.map((p) => `<p>${esc(p)}</p>`).join('')}
        <div class="sites">${sites
          .map((s) => `<button data-x="${s.x}" data-y="${s.y}">Reported outbreak ${esc(s.place)}</button>`)
          .join('')}</div>
        ${objective ? `<div class="request"><span class="kicker">The Minister's request</span><b>${esc(objective.title)}</b> ${esc(objective.describe(w))} <span class="reward">Reward ${costHtml(OBJECTIVE_REWARD)}</span></div>` : ''}
        <p class="hint">Time is stopped until you begin.
          Some residents near each outbreak are already infected and don't know it yet.</p>
      </div>
      <button class="primary" data-begin>Begin the response <kbd>Space</kbd></button>`;
  }
}
