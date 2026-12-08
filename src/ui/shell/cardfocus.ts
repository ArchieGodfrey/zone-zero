import type { Renderer } from '../../render/renderer.ts';

const TOP_PX = 84;
const BOTTOM_PX = 76;
/** The gap pinAbove leaves between a card and the point it points at. */
const PIN_GAP_PX = 22;

/**
 * Moves the camera so a card that has just opened, and the place it points at, sit in the middle of
 * the open view: between the menus on either side, the top bar and the speed controls.
 */
export function centreCard(renderer: Renderer, card: HTMLElement, anchor: { x: number; y: number }): void {
  const left = edge(document.getElementById('command'), 'right') ?? 0;
  const right = edge(document.getElementById('district-panel'), 'left') ?? window.innerWidth;
  const sx = left < right - 200 ? (left + right) / 2 : window.innerWidth / 2;
  const top = TOP_PX;
  const bottom = window.innerHeight - BOTTOM_PX;
  const block = card.offsetHeight + PIN_GAP_PX;
  // The point goes below the middle by half the card, so card and point together are centred.
  const sy = Math.max(top + block, Math.min(bottom - 10, (top + bottom) / 2 + block / 2));
  const centre = renderer.screenToGround(window.innerWidth / 2, window.innerHeight / 2);
  const there = renderer.screenToGround(sx, sy);
  renderer.flyTo(anchor.x - (there.x - centre.x), anchor.y - (there.y - centre.y));
}

/** Where a side panel's inner edge is, if it is showing and not folded away. */
function edge(panel: HTMLElement | null, side: 'left' | 'right'): number | undefined {
  if (!panel || panel.hidden) return undefined;
  const r = panel.getBoundingClientRect();
  if (r.width === 0 || r.width < 80) return undefined;
  return side === 'right' ? r.right : r.left;
}
