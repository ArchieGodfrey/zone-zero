const SHOW_AFTER_MS = 280;
const OFFSET_PX = 14;
/** Touch has no hover: holding a finger on something this long shows its tip instead. */
const LONG_PRESS_MS = 450;
const LONG_PRESS_SLOP_PX = 10;

/**
 * One styled tooltip for the whole UI: any element with a `data-tip` attribute shows it on hover.
 * Line breaks in the text are kept. Replaces native `title` tooltips, which are slow and unstyled.
 */
export function installTooltips(): void {
  const tip = document.createElement('div');
  tip.id = 'tooltip';
  tip.hidden = true;
  document.body.appendChild(tip);

  let target: HTMLElement | null = null;
  let timer = 0;
  let x = 0;
  let y = 0;

  const place = () => {
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const left = Math.min(window.innerWidth - width - 8, x + OFFSET_PX);
    const top = y + OFFSET_PX + height > window.innerHeight - 8 ? y - height - OFFSET_PX : y + OFFSET_PX;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.max(8, top)}px`;
  };

  let touch = false;
  let press = 0;
  let pressAt = { x: 0, y: 0 };
  /** The click that ends a long press only closes the tip; it doesn't press the button. */
  let swallowClick = false;

  document.addEventListener('mouseover', (e) => {
    if (touch) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (el === target) return;
    target = el;
    window.clearTimeout(timer);
    tip.hidden = true;
    if (!el) return;
    timer = window.setTimeout(() => {
      if (target !== el || !el.isConnected) return;
      tip.textContent = el.dataset.tip ?? '';
      tip.hidden = false;
      place();
    }, SHOW_AFTER_MS);
  });
  document.addEventListener('mousemove', (e) => {
    x = e.clientX;
    y = e.clientY;
    if (!tip.hidden) place();
  });
  document.addEventListener('pointerdown', (e) => {
    window.clearTimeout(timer);
    window.clearTimeout(press);
    tip.hidden = true;
    touch = e.pointerType === 'touch';
    if (!touch) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (!el) return;
    pressAt = { x: e.clientX, y: e.clientY };
    press = window.setTimeout(() => {
      tip.textContent = el.dataset.tip ?? '';
      tip.hidden = false;
      x = pressAt.x;
      y = pressAt.y - 40;
      place();
      swallowClick = true;
    }, LONG_PRESS_MS);
  });
  document.addEventListener('pointermove', (e) => {
    if (Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > LONG_PRESS_SLOP_PX) window.clearTimeout(press);
  });
  document.addEventListener('pointerup', () => window.clearTimeout(press));
  document.addEventListener(
    'click',
    (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.preventDefault();
      e.stopPropagation();
    },
    true,
  );
}
