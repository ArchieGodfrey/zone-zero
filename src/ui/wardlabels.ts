import type { Renderer } from '../render/renderer.ts';
import { canAnnex, compliance } from '../sim/wards.ts';
import type { Ward, World } from '../sim/world.ts';
import { esc } from './dom.ts';

/** Below this zoom ward names show by themselves; closer in, only on the Wards layer. */
const SHOW_BELOW_ZOOM = 1.1;
const REFRESH_MS = 400;

/**
 * A label at the middle of every ward: its name, whether it is yours, and its compliance. Wards you
 * could annex now are marked. Clicking one opens its panel.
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

  update(w: World, renderer: Renderer, layerOn: boolean): void {
    this.wards = w.wards;
    while (this.labels.length < w.wards.length) {
      const b = document.createElement('button');
      b.className = 'ward-label';
      b.dataset.ward = String(this.labels.length);
      this.root.append(b);
      this.labels.push(b);
    }
    const show = layerOn || renderer.zoom < SHOW_BELOW_ZOOM;
    this.root.hidden = !show;
    if (!show) return;
    const refresh = performance.now() - this.refreshedAt > REFRESH_MS;
    if (refresh) this.refreshedAt = performance.now();
    w.wards.forEach((ward, k) => {
      const b = this.labels[k];
      const p = renderer.groundToScreen(ward.x, ward.y);
      b.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
      if (!refresh) return;
      const open = ward.status === 'unclaimed' && canAnnex(w, ward).ok;
      b.dataset.status = open ? 'open' : ward.status;
      const html = `<b>${esc(ward.name)}</b><small>${ward.status === 'unclaimed' ? (open ? 'Can annex' : 'Not yours') : ward.status === 'developed' ? 'Developed' : 'Yours'} · ${compliance(w, ward)}%</small>`;
      if (b.innerHTML !== html) b.innerHTML = html;
    });
  }
}
