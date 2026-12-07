import type { World } from '../../game/core/world.ts';
import { SCIENTISTS } from '../../game/features/scientists/config.ts';
import { METRES_PER_LEVEL } from '../../render/buildings.ts';

const ABOVE_ROOF_M = 3;

/** A small bar over each home a scientist is inside, filling as they take samples. */
export class SamplingBars {
  private readonly root: HTMLElement;
  private readonly bars: HTMLElement[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  update(w: World, toScreen: (x: number, y: number, z: number) => { x: number; y: number }): void {
    let n = 0;
    for (const s of w.scientists.list) {
      if (s.dead || s.phase !== 'sampling') continue;
      const h = w.city.homes[s.stops[s.stop]];
      const p = toScreen(h.x, h.y, h.levels * METRES_PER_LEVEL + ABOVE_ROOF_M);
      const bar = this.bars[n] ?? this.add();
      n++;
      bar.hidden = false;
      bar.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -100%)`;
      const done = Math.min(1, (w.t - s.from) / SCIENTISTS.sampleSeconds);
      (bar.firstElementChild as HTMLElement).style.width = `${Math.round(done * 100)}%`;
    }
    for (let k = n; k < this.bars.length; k++) this.bars[k].hidden = true;
  }

  private add(): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'sample-bar';
    bar.title = 'Taking samples';
    bar.append(document.createElement('i'));
    this.root.append(bar);
    this.bars.push(bar);
    return bar;
  }
}
