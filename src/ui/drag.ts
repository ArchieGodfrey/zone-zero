import { isCompact } from './compact.ts';

const KEY = 'zone-zero:panels';
const KEEP_ON_SCREEN_PX = 60;
const DRAG_THRESHOLD_PX = 3;

type Positions = Record<string, { left: number; top: number }>;

function load(): Positions {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Positions;
  } catch {
    return {};
  }
}

const positions = load();
const panels = new Map<string, HTMLElement>();

/**
 * Lets the player move a panel by dragging its header (any element matching `handle` that isn't
 * a control). The position is remembered between visits.
 */
export function makeDraggable(root: HTMLElement, handle: string): void {
  // On a small screen panels have fixed places; a dragged position from a big screen would strand them.
  if (isCompact()) return;
  const id = root.id;
  panels.set(id, root);
  const saved = positions[id];
  if (saved) place(root, saved.left, saved.top);
  root.addEventListener('pointerdown', (e) => {
    const target = e.target as HTMLElement;
    if (e.button !== 0 || !target.closest(handle) || target.closest('button, input, select, a, [data-x]')) return;
    const rect = root.getBoundingClientRect();
    const dx = e.clientX - rect.left;
    const dy = e.clientY - rect.top;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD_PX) return;
      moved = true;
      root.classList.add('dragging');
      place(root, ev.clientX - dx, ev.clientY - dy);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      root.classList.remove('dragging');
      if (!moved) return;
      const r = root.getBoundingClientRect();
      positions[id] = { left: r.left, top: r.top };
      localStorage.setItem(KEY, JSON.stringify(positions));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  });
}

/** Puts every movable panel back where the layout places it. */
export function resetPanels(): void {
  for (const id of Object.keys(positions)) delete positions[id];
  localStorage.removeItem(KEY);
  for (const root of panels.values()) {
    root.style.left = root.style.top = root.style.right = root.style.bottom = root.style.transform = '';
    root.classList.remove('moved');
  }
}

function place(root: HTMLElement, left: number, top: number): void {
  const x = Math.min(window.innerWidth - KEEP_ON_SCREEN_PX, Math.max(KEEP_ON_SCREEN_PX - root.offsetWidth, left));
  const y = Math.min(window.innerHeight - KEEP_ON_SCREEN_PX, Math.max(0, top));
  root.style.left = `${x}px`;
  root.style.top = `${y}px`;
  root.style.right = 'auto';
  root.style.bottom = 'auto';
  root.style.transform = 'none';
  root.classList.add('moved');
}
