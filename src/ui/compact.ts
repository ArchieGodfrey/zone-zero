/** Phones held sideways and other small screens: panels become drawers and everything tightens. */
const COMPACT = matchMedia('(max-height: 560px), (max-width: 900px)');
const TOUCH = matchMedia('(pointer: coarse)');

export const isCompact = () => COMPACT.matches;

/** Mirrors the screen's size and input onto `<html>` classes, which the stylesheet keys on. */
export function watchScreen(onChange: (compact: boolean) => void = () => {}): void {
  const sync = () => {
    document.documentElement.classList.toggle('compact', COMPACT.matches);
    document.documentElement.classList.toggle('touch', TOUCH.matches);
    onChange(COMPACT.matches);
  };
  COMPACT.addEventListener('change', sync);
  TOUCH.addEventListener('change', sync);
  sync();
}

/** A side panel left alone this long on a small screen folds down to its title. */
const IDLE_MS = 12000;
const CHECK_MS = 1000;

/**
 * On a small screen, side panels fold down to their title bar when they aren't being read: the
 * moment the player touches the map, or after a while untouched. A tap on a folded panel opens
 * it; a panel opens by itself whenever it is shown again. Nothing happens on a big screen.
 */
export class PanelFolder {
  private readonly lastTouched = new Map<HTMLElement, number>();
  private readonly panels: HTMLElement[];
  /** Panels that fold away entirely (the story drawer) rather than to a title bar. */
  private readonly drawers: HTMLElement[];

  constructor(panels: HTMLElement[], drawers: HTMLElement[], map: HTMLElement) {
    this.panels = panels;
    this.drawers = drawers;
    map.addEventListener('pointerdown', () => this.foldAll());
    for (const p of panels) {
      this.lastTouched.set(p, performance.now());
      p.addEventListener('pointerdown', () => this.lastTouched.set(p, performance.now()), true);
      // The tap that opens a folded panel shouldn't also press whatever is under the fold.
      p.addEventListener(
        'click',
        (e) => {
          if (!p.classList.contains('folded')) return;
          e.preventDefault();
          e.stopPropagation();
          this.open(p);
        },
        true,
      );
      new MutationObserver(() => {
        if (!p.hidden) this.open(p);
      }).observe(p, { attributes: true, attributeFilter: ['hidden'] });
    }
    for (const d of drawers) d.addEventListener('pointerdown', () => this.lastTouched.set(d, performance.now()), true);
    setInterval(() => this.foldIdle(), CHECK_MS);
  }

  open(p: HTMLElement): void {
    p.classList.remove('folded');
    this.lastTouched.set(p, performance.now());
  }

  /** Also run when the map is touched on a small screen, e.g. to fold the story drawer. */
  onFoldAll: () => void = () => {};

  private foldAll(): void {
    if (!isCompact()) return;
    this.onFoldAll();
    for (const p of this.panels) if (!p.hidden) p.classList.add('folded');
    for (const d of this.drawers) d.classList.remove('open');
  }

  private foldIdle(): void {
    if (!isCompact()) return;
    const now = performance.now();
    for (const p of this.panels) {
      if (!p.hidden && !p.classList.contains('folded') && now - (this.lastTouched.get(p) ?? 0) > IDLE_MS) p.classList.add('folded');
    }
    for (const d of this.drawers) {
      if (d.classList.contains('open') && now - (this.lastTouched.get(d) ?? 0) > IDLE_MS) d.classList.remove('open');
    }
  }
}
