import type { World } from '../../game/core/world.ts';

/** A countdown over each strike's drop zone until it lands. */
export class StrikeCountdowns {
  private readonly root: HTMLElement;
  private readonly labels: HTMLElement[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
  }

  update(w: World, toScreen: (x: number, y: number) => { x: number; y: number }): void {
    w.measures.strikes.forEach((s, k) => {
      const label = this.labels[k] ?? this.add();
      label.hidden = false;
      label.textContent = `Strike · ${Math.max(0, Math.ceil(s.at - w.t))}s`;
      const p = toScreen(s.x, s.y);
      label.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
    });
    for (let k = w.measures.strikes.length; k < this.labels.length; k++) this.labels[k].hidden = true;
  }

  private add(): HTMLElement {
    const label = document.createElement('div');
    label.className = 'strike-countdown';
    this.root.append(label);
    this.labels.push(label);
    return label;
  }
}
