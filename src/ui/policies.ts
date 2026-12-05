import { POLICY } from '../sim/config.ts';
import { adoptedIn, canAdopt, POLICY_TREES, TREE_IDS, wardsNeeded, type TreeId } from '../sim/policies.ts';
import type { Sim } from '../sim/sim.ts';
import { heldWards } from '../sim/wards.ts';
import { esc } from './dom.ts';

const REFRESH_MS = 500;

/**
 * The four policy trees side by side: what each has adopted, what comes next and what it costs,
 * and which way to win it leans towards. Later policies open as you hold more wards.
 */
export class PoliciesPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
    root.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-tree]');
      if (!b || b.disabled) return;
      sim.adoptPolicy(b.dataset.tree as TreeId);
      this.refreshedAt = 0;
    });
  }

  update(open: boolean): void {
    if (!open) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    const trees = TREE_IDS.map((t) => {
      const spec = POLICY_TREES[t];
      const done = adoptedIn(w, t);
      const check = canAdopt(w, t);
      const rows = spec.policies
        .map((p, k) => {
          const state = k < done ? 'adopted' : k === done ? 'next' : 'later';
          return `<li class="${state}" data-tip="${esc(p.effect)}"><b>${esc(p.name)}</b><small>${k < done ? 'Adopted' : `${POLICY.costs[k]} authority · ${wardsNeeded(w, k)} ward${wardsNeeded(w, k) === 1 ? '' : 's'}`}</small><span>${esc(p.effect)}</span></li>`;
        })
        .join('');
      const button =
        done < 4
          ? `<button class="primary" data-tree="${t}" ${check.ok ? '' : 'disabled'} data-tip="${esc(check.ok ? spec.policies[done].effect : check.why)}">Adopt ${esc(spec.policies[done].name)} · ${check.cost} authority</button>${check.ok ? '' : `<p class="hint">${esc(check.why)}.</p>`}`
          : '';
      return `<div class="tree"><h4>${esc(spec.name)} <small>leans to ${esc(spec.leans.toLowerCase())}</small></h4><ol>${rows}</ol>
        <p class="finisher ${done === 4 ? 'done' : ''}" data-tip="Adopt all four to earn it"><b>${esc(spec.finisher.name)}</b> ${esc(spec.finisher.effect)}</p>${button}</div>`;
    }).join('');
    const html = `<h3>Policies</h3><p class="hint">Bought with authority (${Math.floor(w.authority)} now), in order. Later policies need more wards held (${heldWards(w).length} now).</p><div class="trees">${trees}</div>`;
    if (this.root.innerHTML !== html) this.root.innerHTML = html;
  }
}
