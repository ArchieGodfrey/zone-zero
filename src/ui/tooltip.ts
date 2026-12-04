const SHOW_AFTER_MS = 280;
const OFFSET_PX = 14;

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

  document.addEventListener('mouseover', (e) => {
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
  document.addEventListener('pointerdown', () => {
    window.clearTimeout(timer);
    tip.hidden = true;
  });
}
