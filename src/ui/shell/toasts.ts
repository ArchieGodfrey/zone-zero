import type { World } from '../../game/core/world.ts';
import type { GameEvent } from '../../game/core/events.ts';
import { esc } from '../dom.ts';

const SHOW_MS = 5000;
const MAX = 4;

/** Danger and good news as cards at the top of the screen; everything else stays in the log. */
export class Toasts {
  private readonly root: HTMLElement;
  private seen = 0;
  onFocus: (x: number, y: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-x]');
      if (card) this.onFocus(Number(card.dataset.x), Number(card.dataset.y));
    });
  }

  update(w: World): void {
    const fresh = w.events.entries.filter((e) => e.seq > this.seen);
    if (fresh.length === 0) return;
    this.seen = w.events.latestSeq;
    for (const e of fresh) if (e.severity === 'danger' || e.severity === 'good' || e.kind === 'measure') this.show(e);
  }

  private show(e: GameEvent): void {
    const card = document.createElement('div');
    card.className = `toast ${e.severity}`;
    if (e.x !== undefined) {
      card.dataset.x = String(e.x);
      card.dataset.y = String(e.y);
    }
    card.innerHTML = esc(e.text);
    this.root.prepend(card);
    while (this.root.children.length > MAX) this.root.lastElementChild?.remove();
    setTimeout(() => card.remove(), SHOW_MS);
  }
}
