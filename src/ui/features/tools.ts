import type { Sim } from '../../game/sim.ts';
import { ABILITIES } from '../../game/features/abilities/config.ts';
import { canUse, cooldownLeft } from '../../game/features/abilities/queries.ts';
import type { AbilityId } from '../../game/features/abilities/types.ts';
import { esc } from '../dom.ts';

const IDS = Object.keys(ABILITIES) as AbilityId[];
const REFRESH_MS = 200;

/** The tool dock: map tools you arm, then use with a click (or a drag, for barricades). */
export class ToolDock {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private refreshedAt = 0;
  armed: AbilityId | null = null;
  onArm: (id: AbilityId | null) => void = () => {};

  constructor(root: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
    root.innerHTML = IDS.map(
      (id) => `<button class="tool" data-tool="${id}" data-tip="${esc(ABILITIES[id].blurb)}">
        <span class="key">${ABILITIES[id].key}</span><b>${ABILITIES[id].name}</b><em>${ABILITIES[id].cost}${id === 'barricade' ? '/cell' : ''}</em><i class="cooldown"></i></button>`,
    ).join('');
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]');
      if (b) this.toggle(b.dataset.tool as AbilityId);
    });
  }

  toggle(id: AbilityId): void {
    this.arm(this.armed === id ? null : id);
  }

  arm(id: AbilityId | null): void {
    this.armed = id;
    this.refreshedAt = 0;
    this.onArm(id);
  }

  keyFor(key: string): AbilityId | undefined {
    return IDS.find((id) => ABILITIES[id].key === key);
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const w = this.sim.world;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-tool]')) {
      const id = b.dataset.tool as AbilityId;
      b.classList.toggle('armed', this.armed === id);
      b.classList.toggle('unavailable', !canUse(w, id).ok);
      const left = cooldownLeft(w, id);
      const bar = b.querySelector('.cooldown') as HTMLElement;
      bar.style.width = ABILITIES[id].cooldown > 0 ? `${(left / ABILITIES[id].cooldown) * 100}%` : '0';
    }
  }
}
