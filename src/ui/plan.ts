import { STRUCTURE_TEXT } from '../sim/structures.ts';
import { VEHICLE_TEXT } from '../sim/vehicles.ts';
import type { World } from '../sim/world.ts';
import type { Controls } from './controls.ts';
import { costHtml, esc } from './dom.ts';
import { affordable, draftLabel, totalCost, type Draft } from './drafts.ts';

const NAMES = { vehicle: (k: keyof typeof VEHICLE_TEXT) => VEHICLE_TEXT[k].name, structure: (k: keyof typeof STRUCTURE_TEXT) => STRUCTURE_TEXT[k].name };

/**
 * Everything bought is planned first, the same way: it appears here (and on the map) until
 * confirmed. One chip per item, each removable; the total turns red when you can't afford it.
 */
export class PlanBar {
  private readonly root: HTMLElement;
  private readonly controls: Controls;
  private html = '';

  constructor(root: HTMLElement, controls: Controls) {
    this.root = root;
    this.controls = controls;
    root.addEventListener('pointerdown', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!button) return;
      if (button.dataset.remove !== undefined) controls.removeDraft(Number(button.dataset.remove));
      else if (button.dataset.plan === 'confirm') controls.confirmDrafts();
      else if (button.dataset.plan === 'clear') controls.clearDrafts();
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
    const cost = totalCost(drafts.map((d) => d.cost));
    const ok = affordable(cost, w.stock);
    const chips = drafts
      .map((d, i) => `<span class="plan-item">${esc(draftLabel(d, NAMES))}<button class="link" data-remove="${i}" aria-label="Remove">✕</button></span>`)
      .join('');
    return `<div class="items">${chips}</div>
      <span class="total${ok ? '' : ' short'}">${costHtml(cost)}</span>
      <button class="primary" data-plan="confirm">Confirm <kbd>⏎</kbd></button>
      <button class="link" data-plan="clear">Clear <kbd>Esc</kbd></button>`;
  }
}
