import type { World } from '../../game/core/world.ts';
import { SCIENTISTS } from '../../game/features/scientists/config.ts';
import { fullHp } from '../../game/features/squads/queries.ts';
import { HELI_ALT_M } from '../../render/vehicles.ts';

/** How far under a unit its bar sits, in pixels. */
const BELOW_PX = 12;

/** A small health bar under every unit that has taken damage; a unit at full health shows none. */
export class HealthBars {
  private readonly root: HTMLElement;
  private readonly bars: HTMLElement[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  update(w: World, toScreen: (x: number, y: number, z: number) => { x: number; y: number }): void {
    const units = [
      ...w.squads.list.filter((s) => !s.dead).map((s) => ({ x: s.x, y: s.y, share: s.hp / Math.max(fullHp(w), s.hp), z: s.team === 'heli' && s.parked === null ? HELI_ALT_M : 0 })),
      ...w.scientists.list.filter((s) => !s.dead).map((s) => ({ x: s.x, y: s.y, share: s.hp / SCIENTISTS.hp, z: 0 })),
    ];
    let n = 0;
    for (const u of units) {
      if (u.share >= 0.999) continue;
      const p = toScreen(u.x, u.y, u.z);
      const bar = this.bars[n] ?? this.add();
      n++;
      bar.hidden = false;
      bar.className = `health-bar ${u.share < 0.3 ? 'low' : u.share < 0.6 ? 'mid' : ''}`;
      bar.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y + BELOW_PX)}px) translate(-50%, 0)`;
      (bar.firstElementChild as HTMLElement).style.width = `${Math.round(u.share * 100)}%`;
    }
    for (let k = n; k < this.bars.length; k++) this.bars[k].hidden = true;
  }

  private add(): HTMLElement {
    const bar = document.createElement('div');
    bar.append(document.createElement('i'));
    this.root.append(bar);
    this.bars.push(bar);
    return bar;
  }
}
