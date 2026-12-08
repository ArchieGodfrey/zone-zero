export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

export const percent = (share: number) => `${Math.round(share * 100)}%`;

const rendered = new WeakMap<HTMLElement, string>();

/**
 * Sets an element's HTML only when it changed, patching the existing nodes in place rather than
 * replacing them, so the element under the pointer stays the same one: hover and clicks survive
 * the refreshes that keep panels live.
 */
/** A map card's contents in a box that scrolls when the card is taller than the screen allows. */
export const scrolling = (html: string) => `<div class="card-scroll">${html}</div>`;

export function render(root: HTMLElement, html: string): void {
  if (rendered.get(root) === html) return;
  rendered.set(root, html);
  const next = document.createElement('template');
  next.innerHTML = html;
  patchChildren(root, next.content);
}

function patchChildren(target: Node, source: Node): void {
  const want = [...source.childNodes];
  for (let k = 0; k < want.length; k++) {
    const have = target.childNodes[k];
    const node = want[k];
    if (!have) target.appendChild(node.cloneNode(true));
    else if (!sameKind(have, node)) target.replaceChild(node.cloneNode(true), have);
    else if (node.nodeType === Node.ELEMENT_NODE) {
      patchAttributes(have as Element, node as Element);
      patchChildren(have, node);
    } else if (have.nodeValue !== node.nodeValue) have.nodeValue = node.nodeValue;
  }
  while (target.childNodes.length > want.length) target.lastChild?.remove();
}

const sameKind = (a: Node, b: Node) => a.nodeType === b.nodeType && a.nodeName === b.nodeName;

function patchAttributes(have: Element, want: Element): void {
  for (const a of [...have.attributes]) if (!want.hasAttribute(a.name)) have.removeAttribute(a.name);
  for (const a of [...want.attributes]) if (have.getAttribute(a.name) !== a.value) have.setAttribute(a.name, a.value);
}

const PIN_GAP_PX = 22;
const EDGE_PX = 10;
const TOP_CLEAR_PX = 84;

/** Places a card above a point on screen, its pointer at the point, kept inside the window. */
export function pinAbove(card: HTMLElement, x: number, y: number): void {
  const w = card.offsetWidth;
  const h = card.offsetHeight;
  const left = Math.max(EDGE_PX, Math.min(window.innerWidth - w - EDGE_PX, x - w / 2));
  // Clear of the top bar and the alerts across the top.
  const top = Math.max(TOP_CLEAR_PX, Math.min(window.innerHeight - h - EDGE_PX, y - h - PIN_GAP_PX));
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  // The pointer stays over the point even when the card is pushed along an edge.
  card.style.setProperty('--pointer-x', `${Math.max(16, Math.min(w - 16, x - left))}px`);
  card.classList.toggle('below', top > y - h - PIN_GAP_PX + 1);
}

/** One figure as a tile: coloured when there is any of it. */
export function fact(value: number | string, label: string, tone: string, tip = ''): string {
  const none = value === 0 || value === '–';
  return `<div class="fact ${none ? 'none' : tone}" ${tip ? `data-tip="${esc(tip)}"` : ''}><b>${value}</b><span>${label}</span></div>`;
}
