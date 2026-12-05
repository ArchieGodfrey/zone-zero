import type { Sim } from '../sim/sim.ts';
import { el } from './dom.ts';

/** How long an order can be taken back. */
const UNDO_MS = 8000;

interface Entry {
  label: string;
  undo: () => void;
  until: number;
}

/**
 * Ctrl/Cmd+Z and a button by the dock. By day, when time is stopped, any action can be taken back,
 * one at a time back to dawn. At night only the last area order or move can, for a few seconds.
 */
export class Undo {
  private entry: Entry | null = null;
  private readonly root = el('undo');
  private readonly sim: Sim;
  private shown = '';
  /** After a day action is taken back: what was selected may no longer exist. */
  onUndone: () => void = () => {};

  constructor(sim: Sim) {
    this.sim = sim;
    this.root.addEventListener('click', () => this.run());
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && (this.sim.canUndo || this.entry)) {
        e.preventDefault();
        this.run();
      }
    });
  }

  record(label: string, undo: () => void): void {
    if (this.sim.world.phase === 'day') return;
    this.entry = { label, undo, until: performance.now() + UNDO_MS };
  }

  update(): void {
    if (this.entry && performance.now() > this.entry.until) this.entry = null;
    const html = this.sim.canUndo ? 'Undo <kbd>Ctrl Z</kbd>' : this.entry ? `Undo ${this.entry.label} <kbd>Ctrl Z</kbd>` : '';
    if (html === this.shown) return;
    this.shown = html;
    this.root.innerHTML = `↶ ${html}`;
    this.root.hidden = html === '';
  }

  private run(): void {
    if (this.sim.canUndo) {
      this.sim.undo();
      this.onUndone();
      return;
    }
    const e = this.entry;
    this.entry = null;
    e?.undo();
  }
}

/** Shared so every panel that gives orders can offer to take them back. */
export const undo = { current: null as Undo | null };

export function recordUndo(label: string, fn: () => void): void {
  undo.current?.record(label, fn);
}
