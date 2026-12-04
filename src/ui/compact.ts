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
