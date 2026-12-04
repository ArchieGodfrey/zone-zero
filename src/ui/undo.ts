import { el } from './dom.ts';

/** How long an order can be taken back. */
const UNDO_MS = 8000;

interface Entry {
  label: string;
  undo: () => void;
  until: number;
}

/**
 * Takes back the last order for a few seconds after it is given: a button by the dock, and
 * Ctrl/Cmd+Z. Mainly a safety net for area orders given by mistake.
 */
export class Undo {
  private entry: Entry | null = null;
  private readonly root = el('undo');

  constructor() {
    this.root.addEventListener('click', () => this.run());
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && this.entry) {
        e.preventDefault();
        this.run();
      }
    });
  }

  record(label: string, undo: () => void): void {
    this.entry = { label, undo, until: performance.now() + UNDO_MS };
    this.root.innerHTML = `↶ Undo ${label} <kbd>Ctrl Z</kbd>`;
    this.root.hidden = false;
  }

  update(): void {
    if (this.entry && performance.now() > this.entry.until) this.clear();
  }

  private run(): void {
    const e = this.entry;
    this.clear();
    e?.undo();
  }

  private clear(): void {
    this.entry = null;
    this.root.hidden = true;
  }
}

/** Shared so every panel that gives orders can offer to take them back. */
export const undo = { current: null as Undo | null };

export function recordUndo(label: string, fn: () => void): void {
  undo.current?.record(label, fn);
}
