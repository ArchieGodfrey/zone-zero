import type { Controls, CycleKind } from './controls.ts';
import { HoverMenu } from './hovermenu.ts';

const REFRESH_MS = 500;

const TITLE: Record<CycleKind, string> = {
  alerts: 'Alerts',
  zombies: 'Hordes in sight',
  squads: 'Units',
  shelters: 'Shelters',
  finds: 'Finds',
};

/** Keeps the counts on the Tab chips current, and dims chips with nothing to visit. */
export class CycleCounts {
  private refreshedAt = 0;

  update(controls: Controls): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const counts = controls.cycleCounts();
    for (const [kind, n] of Object.entries(counts) as [CycleKind, number][]) {
      const badge = document.querySelector<HTMLElement>(`[data-count="${kind}"]`);
      if (!badge) continue;
      badge.textContent = String(n);
      badge.closest('button')?.classList.toggle('empty', n === 0);
    }
  }
}

/**
 * A quick-select list over each Tab chip. Clicking a chip pins its list and makes it what Tab
 * cycles; picking an entry flies there and selects it.
 */
export function cycleMenu(root: HTMLElement, controls: Controls): HoverMenu<CycleKind> {
  const chips = new Map<CycleKind, HTMLElement>();
  for (const chip of document.querySelectorAll<HTMLElement>('[data-cycle]')) chips.set(chip.dataset.cycle as CycleKind, chip);
  const menu = new HoverMenu<CycleKind>(
    root,
    chips,
    (kind) => {
      const targets = controls.targets(kind);
      return {
        title: TITLE[kind],
        empty: 'Nothing right now.',
        rows: targets.map((t, i) => ({
          icon: t.icon,
          label: t.label,
          detail: t.detail,
          pick: () => {
            controls.setCycleKind(kind);
            controls.goTo(kind, i, targets);
          },
        })),
      };
    },
    'above',
  );
  menu.onPin = (kind) => controls.setCycleKind(kind);
  return menu;
}
