import type { Renderer } from '../render/renderer.ts';
import { canAnnex, compliance, explorable } from '../sim/wards.ts';
import type { Ward, World } from '../sim/world.ts';
import { esc } from './dom.ts';

const REFRESH_MS = 400;

/**
 * A label at the middle of every district you know (and of the unexplored ones next to them): its
 * name, whether it is yours, and its compliance. Clicking one opens its panel.
 */
export class WardLabels {
  private readonly root: HTMLElement;
  private readonly labels: HTMLButtonElement[] = [];
  private refreshedAt = 0;
  onPick: (ward: Ward) => void = () => {};

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'ward-labels game-ui';
    // Straight after the map, so every panel stacks above the labels.
    parent.after(this.root);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ward]');
      if (b) this.onPick(this.wards[Number(b.dataset.ward)]);
    });
  }

  private wards: Ward[] = [];

  update(w: World, renderer: Renderer): void {
    this.wards = w.wards;
    while (this.labels.length < w.wards.length) {
      const b = document.createElement('button');
      b.className = 'ward-label';
      b.dataset.ward = String(this.labels.length);
      this.root.append(b);
      this.labels.push(b);
    }
    const refresh = performance.now() - this.refreshedAt > REFRESH_MS;
    if (refresh) this.refreshedAt = performance.now();
    w.wards.forEach((ward, k) => {
      const b = this.labels[k];
      const p = renderer.groundToScreen(ward.x, ward.y);
      b.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
      if (!refresh) return;
      // Districts out of reach stay nameless under the fog; the next ones out invite a party.
      const reachable = explorable(w, ward);
      b.hidden = !ward.known && !reachable;
      if (!ward.known) {
        b.dataset.status = 'unknown';
        const html = '<b>Unexplored</b><small>Send a party</small>';
        if (b.innerHTML !== html) b.innerHTML = html;
        return;
      }
      const open = ward.status === 'unclaimed' && canAnnex(w, ward).ok;
      b.dataset.status = open ? 'open' : ward.status;
      const html = `<b>${esc(ward.name)}</b><small>${ward.status === 'unclaimed' ? (open ? 'Can annex' : 'Not yours') : ward.status === 'developed' ? 'Developed' : 'Yours'} · ${compliance(w, ward)}%</small>`;
      if (b.innerHTML !== html) b.innerHTML = html;
    });
  }
}
