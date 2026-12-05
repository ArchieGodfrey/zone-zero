import { VIRUS } from '../sim/config.ts';
import type { Sim } from '../sim/sim.ts';
import { BRANCH_IDS, BRANCHES, investing, intelOnNext, MUTATIONS } from '../sim/virus.ts';
import { esc } from './dom.ts';

const REFRESH_MS = 500;

/**
 * The virus as an opponent with a plan: its three branches, what it already has, the branch it
 * is investing in and how close it is to the next trait. Research (or the city hospital) names the
 * trait before it arrives, so it can be answered in advance.
 */
export class VirusPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
  }

  update(open: boolean): void {
    if (!open) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    const plan = investing(w);
    const named = intelOnNext(w);
    const progress = plan ? Math.min(1, w.virus.points / plan.next.cost) : 1;
    const branches = BRANCH_IDS.map((b) => {
      const traits = BRANCHES[b].traits
        .map((id, k) => {
          const owned = w.mutations.includes(id);
          const next = plan?.next.id === id;
          const label = owned || (next && named) ? MUTATIONS[id].name : '?';
          return `<li class="${owned ? 'owned' : next ? 'next' : ''}" data-tip="${esc(owned || (next && named) ? MUTATIONS[id].intel : 'Unknown until the lab learns more')}"><b>${esc(label)}</b><small>${VIRUS.traitCosts[k]}</small></li>`;
        })
        .join('');
      const favoured = plan?.branch === b;
      return `<div class="branch ${favoured ? 'favoured' : ''}"><h4>${esc(BRANCHES[b].name)}${favoured ? ' <em>investing</em>' : ''}</h4><ol>${traits}</ol></div>`;
    }).join('');
    const nextLine = plan
      ? `<p>Next: <b>${named ? esc(MUTATIONS[plan.next.id].name) : 'something in ' + esc(BRANCHES[plan.branch].name.toLowerCase())}</b>, at nightfall once it has ${plan.next.cost} points.</p>
         <div class="bar virus"><i style="width:${Math.round(progress * 100)}%"></i></div>
         <p class="hint">${Math.floor(w.virus.points)} / ${plan.next.cost} points. Every bite, break-in and person who turns feeds it; containing an outbreak takes points back.${named ? '' : ' Research (or holding the city hospital) names its next trait.'}</p>`
      : '<p>The virus has nothing left to become.</p>';
    const html = `<h3>The virus</h3>${nextLine}<div class="branches">${branches}</div>`;
    if (this.root.innerHTML !== html) this.root.innerHTML = html;
  }
}
