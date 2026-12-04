import { STRUCTURE_TEXT } from '../sim/structures.ts';
import type { World } from '../sim/world.ts';
import type { Controls } from './controls.ts';
import { costHtml } from './dom.ts';
import { affordable, totalCost, type Draft } from './drafts.ts';

function label(d: Draft): string {
  if (d.kind === 'barricade') return 'barricade';
  if (d.tool === 'squad') return 'squad';
  if (d.tool === 'checkpoint') return 'checkpoint';
  return STRUCTURE_TEXT[d.tool].name.toLowerCase();
}

/** The bar above the dock listing unconfirmed placements, their total cost, and confirm/undo. */
export class PlanBar {
  private readonly root: HTMLElement;
  private readonly controls: Controls;
  private html = '';

  constructor(root: HTMLElement, controls: Controls) {
    this.root = root;
    this.controls = controls;
    root.addEventListener('pointerdown', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.plan;
      if (action === 'confirm') controls.confirmDrafts();
      else if (action === 'undo') controls.undoDraft();
      else if (action === 'cancel') controls.clearDrafts();
    });
  }

  update(w: World): void {
    const drafts = this.controls.drafts;
    const html = drafts.length === 0 ? '' : this.render(w, drafts);
    this.root.hidden = html === '';
    if (html !== this.html) {
      this.html = html;
      this.root.innerHTML = html;
    }
  }

  private render(w: World, drafts: readonly Draft[]): string {
    const counts = new Map<string, number>();
    for (const d of drafts) counts.set(label(d), (counts.get(label(d)) ?? 0) + 1);
    const list = [...counts].map(([name, n]) => (n > 1 ? `${n} ${name}${name.endsWith('s') ? 'es' : 's'}` : `1 ${name}`)).join(', ');
    const cost = totalCost(drafts.map((d) => d.cost));
    const ok = affordable(cost, w.stock);
    return `<span class="label">Planned</span><span>${list}</span><span class="total${ok ? '' : ' short'}">${costHtml(cost)}</span>
      <button class="primary" data-plan="confirm" data-tip="${ok ? 'Pay for these and send the crews.' : "You can't afford all of these: the ones you can afford are ordered first come, first served."}">Confirm <kbd>⏎</kbd></button>
      <button data-plan="undo" data-tip="Remove the last placement.">Undo <kbd>⌫</kbd></button>
      <button class="link" data-plan="cancel" data-tip="Discard every unconfirmed placement.">Cancel <kbd>Esc</kbd></button>`;
  }
}
