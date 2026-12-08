import { isKnownCase } from '../../game/features/city/queries.ts';
import type { World } from '../../game/core/world.ts';
import { awaitingAction } from '../../game/features/scientists/queries.ts';
import { COLOR, toCss } from '../../render/palette.ts';

const REFRESH_MS = 150;
/** Keep arrows this far in from the edges, and clear of the top bar. */
const INSET_PX = 34;
const TOP_PX = 90;
/** Homes in roughly the same direction share one arrow. */
const BUCKET_DEG = 12;

interface Target {
  home: number;
  x: number;
  y: number;
  known: boolean;
}

/**
 * Arrows at the edges of the view pointing to homes that need you and are out of sight: one per
 * direction, with a count when several lie that way. Clicking one goes there.
 */
export class Pointers {
  private readonly root: HTMLElement;
  private refreshedAt = 0;
  /** Flies to the nearest home that way and opens it. */
  onGo: (x: number, y: number, home: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest<HTMLElement>('[data-x]');
      if (a) this.onGo(Number(a.dataset.x), Number(a.dataset.y), Number(a.dataset.home));
    });
  }

  update(w: World, toScreen: (x: number, y: number) => { x: number; y: number }): void {
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const view = visibleArea();
    const cx = (view.left + view.right) / 2;
    const cy = (view.top + view.bottom) / 2;
    const groups = new Map<number, { t: Target; n: number; d: number; angle: number }>();
    for (const h of w.city.homes) {
      if (!awaitingAction(w, h)) continue;
      const p = toScreen(h.x, h.y);
      if (p.x >= view.left && p.x <= view.right && p.y >= view.top && p.y <= view.bottom) continue;
      const angle = Math.atan2(p.y - cy, p.x - cx);
      const bucket = Math.round((angle * 180) / Math.PI / BUCKET_DEG);
      const d = Math.hypot(p.x - cx, p.y - cy);
      const g = groups.get(bucket);
      const t = { home: h.id, x: h.x, y: h.y, known: isKnownCase(h) };
      if (!g) groups.set(bucket, { t, n: 1, d, angle });
      else {
        g.n++;
        if (d < g.d) Object.assign(g, { t, d, angle });
      }
    }
    const html = [...groups.values()]
      .map((g) => {
        const { x, y } = edgePoint(cx, cy, g.angle, view);
        const colour = toCss(g.t.known ? COLOR.sick : COLOR.unwell);
        return `<button class="pointer" data-x="${g.t.x}" data-y="${g.t.y}" data-home="${g.t.home}" style="left:${x}px;top:${y}px;--c:${colour}" data-tip="${g.n === 1 ? 'A sick home needs you' : `${g.n} sick homes need you`} this way">
          <i style="transform:rotate(${g.angle}rad)"></i>${g.n > 1 ? `<b>${g.n}</b>` : ''}</button>`;
      })
      .join('');
    if (this.root.innerHTML !== html) this.root.innerHTML = html;
  }
}

interface Area {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The part of the screen the map can be seen in: below the top bar and between any open side panels. */
function visibleArea(): Area {
  const vw = window.innerWidth;
  let left = 0;
  let right = vw;
  for (const p of document.querySelectorAll<HTMLElement>('.panel')) {
    if (p.hidden || p.offsetParent === null) continue;
    const r = p.getBoundingClientRect();
    if (r.left < vw / 2) left = Math.max(left, r.right);
    else right = Math.min(right, r.left);
  }
  return { left, right, top: TOP_PX, bottom: window.innerHeight };
}

/** Where a ray from the middle of the view at `angle` meets the edge of the visible area, inset. */
function edgePoint(cx: number, cy: number, angle: number, view: Area): { x: number; y: number } {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const left = view.left + INSET_PX;
  const right = view.right - INSET_PX;
  const top = view.top + INSET_PX / 2;
  const bottom = view.bottom - INSET_PX;
  const tx = dx > 0 ? (right - cx) / dx : dx < 0 ? (left - cx) / dx : Infinity;
  const ty = dy > 0 ? (bottom - cy) / dy : dy < 0 ? (top - cy) / dy : Infinity;
  const t = Math.min(tx, ty);
  return { x: cx + dx * t, y: cy + dy * t };
}
