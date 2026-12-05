import type { World } from '../../game/core/world.ts';
import type { GameEvent } from '../../game/core/events.ts';
import { esc } from '../dom.ts';

const SHOW_MS = 5000;
const MAX = 4;
/** Break-ins come thick and fast once hordes form: one card at a time, the log has the rest. */
const BREACH_GAP_MS = 6000;

/** Danger and good news as cards at the top of the screen; everything else stays in the log. */
export class Toasts {
  private readonly root: HTMLElement;
  private seen = 0;
  private breachAt = -Infinity;
  onFocus: (x: number, y: number) => void = () => {};
  /** Sends the nearest squad to a spot; false if there is none to send. */
  onSendSquad: (x: number, y: number) => boolean = () => false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-x]');
      if (!card) return;
      const x = Number(card.dataset.x);
      const y = Number(card.dataset.y);
      if ((e.target as HTMLElement).closest('[data-send]')) {
        if (this.onSendSquad(x, y)) card.remove();
        return;
      }
      this.onFocus(x, y);
    });
  }

  update(w: World): void {
    const fresh = w.events.entries.filter((e) => e.seq > this.seen);
    if (fresh.length === 0) return;
    this.seen = w.events.latestSeq;
    for (const e of fresh) if (e.severity === 'danger' || e.severity === 'good' || e.kind === 'measure' || e.kind === 'breach' || e.kind === 'ability') this.show(e);
  }

  private show(e: GameEvent): void {
    if (e.kind === 'breach') {
      if (performance.now() - this.breachAt < BREACH_GAP_MS) return;
      this.breachAt = performance.now();
    }
    const card = document.createElement('div');
    card.className = `toast ${e.severity}`;
    if (e.x !== undefined) {
      card.dataset.x = String(e.x);
      card.dataset.y = String(e.y);
    }
    card.innerHTML = `<span>${esc(e.text)}</span>${e.kind === 'breach' && e.x !== undefined ? '<button data-send>Send squad</button>' : ''}`;
    this.root.prepend(card);
    while (this.root.children.length > MAX) this.root.lastElementChild?.remove();
    setTimeout(() => card.remove(), SHOW_MS);
  }
}
