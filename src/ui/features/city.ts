import type { Sim } from '../../game/sim.ts';
import { MEASURES } from '../../game/features/measures/config.ts';
import type { CityMeasureId } from '../../game/features/measures/types.ts';
import { esc, render } from '../dom.ts';

const IDS: CityMeasureId[] = ['hygiene', 'surveillance'];
const REFRESH_MS = 250;

/** City-wide measures: things to do before any district reports a thing. */
export class CityPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private refreshedAt = 0;
  open = false;

  constructor(root: HTMLElement, toggle: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
    toggle.addEventListener('click', () => {
      this.open = !this.open;
      this.refreshedAt = 0;
    });
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || b.disabled) return;
      if (b.dataset.city) sim.apply({ kind: 'city-measure', measure: b.dataset.city as CityMeasureId, on: b.dataset.on === '1' });
      if (b.dataset.close !== undefined) this.open = false;
      this.refreshedAt = 0;
    });
  }

  update(): void {
    this.root.hidden = !this.open;
    if (!this.open) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    const buttons = IDS.map((id) => {
      const spec = MEASURES.city[id];
      const on = w.measures.city[id];
      return `<button class="measure ${on ? 'on' : ''}" data-city="${id}" data-on="${on ? 0 : 1}" ${!on && w.measures.authority < spec.start ? 'disabled' : ''}>
        <b>${spec.name}</b><span>${esc(spec.blurb)}</span><em>${on ? `On · ${spec.perSecond}/s · stop` : spec.start}</em></button>`;
    }).join('');
    render(
      this.root,
      `<header><h2>City measures</h2><button class="close" data-close aria-label="Close">×</button></header>
      <div class="measures one">${buttons}</div>
      <p class="hint">Measures across the whole city, for before the reports come in. Click a district for what you can do there.</p>`,
    );
  }
}
