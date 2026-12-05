import type { Renderer } from '../../render/renderer.ts';
import type { Sim } from '../../game/sim.ts';
import { isCured } from '../../game/features/cure/queries.ts';
import { reported } from '../../game/features/infection/queries.ts';
import { isSealed } from '../../game/features/measures/queries.ts';
import { esc, percent, render } from '../dom.ts';

const REFRESH_MS = 400;

/** A label at the middle of every district: its name and what is known of its infection. Click to select. */
export class DistrictLabels {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly labels: HTMLButtonElement[] = [];
  private refreshedAt = 0;
  onPick: (district: number) => void = () => {};

  constructor(parent: HTMLElement, sim: Sim) {
    this.sim = sim;
    this.root = document.createElement('div');
    this.root.className = 'district-labels';
    parent.after(this.root);
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-district]');
      if (b) this.onPick(Number(b.dataset.district));
    });
    for (const d of sim.world.city.districts) {
      const b = document.createElement('button');
      b.className = 'district-label';
      b.dataset.district = String(d.id);
      this.root.append(b);
      this.labels.push(b);
    }
  }

  update(renderer: Renderer, selected: number | null): void {
    const w = this.sim.world;
    const refresh = performance.now() - this.refreshedAt > REFRESH_MS;
    if (refresh) this.refreshedAt = performance.now();
    w.city.districts.forEach((d, k) => {
      const b = this.labels[k];
      const p = renderer.groundToScreen(d.x, d.y);
      b.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
      b.classList.toggle('selected', selected === d.id);
      if (!refresh) return;
      const r = reported(w, d);
      const status = isCured(w, d) ? 'cured' : isSealed(w, d) ? 'sealed' : r.cases > 0 ? 'cases' : 'quiet';
      b.dataset.status = status;
      const detail = status === 'cured' ? 'Cured' : r.share !== null ? `${percent(r.share)} infected` : r.cases > 0 ? `${r.cases} reported` : 'No reports';
      render(b, `<b>${esc(d.name)}</b><small>${detail}${status === 'sealed' ? ' · quarantined' : ''}</small>`);
    });
  }
}
