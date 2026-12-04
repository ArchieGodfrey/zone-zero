import type { Controls } from './controls.ts';

const REFRESH_MS = 300;

/**
 * Control groups as buttons beside the dock, so they work by touch too: tap one to select it
 * (twice to fly there); with units selected, "+" saves them as a new group. Shift+number does the
 * same from the keyboard.
 */
export class GroupStrip {
  private readonly root: HTMLElement;
  private readonly controls: Controls;
  private html = '';
  private refreshedAt = 0;

  constructor(root: HTMLElement, controls: Controls) {
    this.root = root;
    this.controls = controls;
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b) return;
      if (b.dataset.save !== undefined) {
        const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].find((n) => !controls.groupUnits(n));
        if (free) controls.assignGroup(free);
      } else controls.recallGroup(Number(b.dataset.group));
      this.refreshedAt = 0;
    });
    controls.onGroups = () => (this.refreshedAt = 0);
  }

  update(): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const c = this.controls;
    const chips: string[] = [];
    for (let n = 1; n <= 9; n++) {
      const units = c.groupUnits(n);
      if (!units) continue;
      const count = units.squads.length + units.vehicles.length;
      chips.push(`<button data-group="${n}" data-tip="Group ${n}: ${count} unit${count > 1 ? 's' : ''}. Press ${n} to select, twice to go there"><b>${n}</b><span>${count}</span></button>`);
    }
    const sel = c.selection;
    const selected = sel?.kind === 'group' && sel.squads.length + sel.vehicles.length > 0;
    if (selected) chips.push('<button data-save data-tip="Save the selected units as a group (Shift+number)">+ group</button>');
    const html = chips.join('');
    this.root.hidden = html === '';
    if (html !== this.html) {
      this.html = html;
      this.root.innerHTML = html;
    }
  }
}
