import type { Renderer } from '../../render/renderer.ts';
import type { Sim } from '../../game/sim.ts';
import { isLab, labStatus } from '../../game/features/cure/queries.ts';
import { esc, render } from '../dom.ts';

const REFRESH_MS = 500;
/** Markers float this high over the hospital, above most roofs. */
const LIFT_M = 18;

/** A marker over every hospital: where the cure is made, and whether its lab is working. Click to select it. */
export class HospitalMarkers {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly pins: HTMLButtonElement[] = [];
  private refreshedAt = 0;
  onPick: (shelter: number) => void = () => {};

  constructor(parent: HTMLElement, sim: Sim) {
    this.sim = sim;
    this.root = document.createElement('div');
    this.root.className = 'hospital-markers district-labels';
    parent.after(this.root);
    for (const s of sim.world.city.shelters) {
      if (s.kind !== 'hospital') continue;
      const b = document.createElement('button');
      b.className = 'hospital-pin';
      b.dataset.shelter = String(s.id);
      this.root.append(b);
      this.pins.push(b);
    }
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-shelter]');
      if (b) this.onPick(Number(b.dataset.shelter));
    });
  }

  update(renderer: Renderer): void {
    const w = this.sim.world;
    const refresh = performance.now() - this.refreshedAt > REFRESH_MS;
    if (refresh) this.refreshedAt = performance.now();
    for (const b of this.pins) {
      const s = w.city.shelters[Number(b.dataset.shelter)];
      const p = renderer.groundToScreen(s.x, s.y, LIFT_M);
      b.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
      if (!refresh) continue;
      const status = s.overrun ? 'overrun' : isLab(w, s) ? (labStatus(w, s) ? 'stalled' : 'working') : 'none';
      b.dataset.status = status;
      const text = status === 'overrun' ? 'Overrun' : status === 'working' ? 'Lab working' : status === 'stalled' ? 'Lab stalled' : 'Open a lab';
      render(b, `<i>✚</i><b>${esc(s.name)}</b><small>${text}</small>`);
    }
  }

  /** The hospitals in turn, for jumping to them. */
  get ids(): number[] {
    return this.pins.map((b) => Number(b.dataset.shelter));
  }
}
