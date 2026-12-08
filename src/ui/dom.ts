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

export const ICON: Record<'scientist' | 'squad' | 'team' | 'authority' | 'infected', string> = {
  infected: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="3.6"/><path d="M8 1.5v2.9M8 11.6v2.9M1.5 8h2.9M11.6 8h2.9M3.4 3.4l2 2M10.6 10.6l2 2M12.6 3.4l-2 2M5.4 10.6l-2 2"/></svg>',
  scientist: '<svg viewBox="0 0 16 16"><path d="M6 1.5h4M6.5 1.5v4.2L2.6 12.6a1.3 1.3 0 0 0 1.1 1.9h8.6a1.3 1.3 0 0 0 1.1-1.9L9.5 5.7V1.5M4.5 10h7"/></svg>',
  squad: '<svg viewBox="0 0 16 16"><path d="M8 1.5l5.5 2v4.2c0 3.3-2.3 5.6-5.5 6.8-3.2-1.2-5.5-3.5-5.5-6.8V3.5z"/></svg>',
  team: '<svg viewBox="0 0 16 16"><path d="M5.5 1.5h5M6.5 1.5v10a1.5 1.5 0 0 0 3 0v-10M6.5 7h3"/></svg>',
  authority: '<svg viewBox="0 0 16 16"><path d="M3.5 14.5v-13M3.5 2h9l-2 3 2 3h-9"/></svg>',
};
/** Funds in hand, kept up to date by the top bar, so every price can say whether it is affordable. */
export const wallet = { funds: Infinity };

const NAME = { scientist: ['scientist', 'scientists'], squad: ['squad', 'squads'], team: ['test team', 'test teams'] } as const;

/** What something costs, as a row of chips: funds once or a minute, the units it takes, and authority. */
export interface Cost {
  funds?: number;
  /** Funds a minute the district stops earning while it runs. */
  perMinute?: number;
  scientist?: number;
  squad?: number;
  team?: number;
  /** Units short: their chip shows red. */
  short?: boolean;
  /** A line under the chips, such as how many are free. */
  note?: string;
  /** Authority lost at once, 0 to 1, and where. */
  authority?: number;
  where?: string;
}

export function costs(c: Cost): string {
  const out: string[] = [];
  const need = c.funds !== undefined ? Math.ceil(c.funds - wallet.funds) : 0;
  if (c.funds !== undefined)
    out.push(c.funds <= 0 ? '<i class="cost funds">Free</i>' : need > 0 ? `<i class="cost funds short" data-tip="Not enough funds">−$${c.funds}</i>` : `<i class="cost funds" data-tip="Funds, paid once">−$${c.funds}</i>`);
  if (c.perMinute) out.push(`<i class="cost funds rate" data-tip="Funds a minute the district stops earning while it runs">−$${c.perMinute}/min</i>`);
  for (const unit of ['scientist', 'squad', 'team'] as const) {
    const n = c[unit];
    if (!n) continue;
    out.push(`<i class="cost unit ${c.short ? 'short' : ''}" data-tip="Takes ${n} ${NAME[unit][n === 1 ? 0 : 1]}${c.short ? ': not enough free' : ''}">${ICON[unit]}${n}</i>`);
  }
  if (c.authority) out.push(`<i class="cost authority" data-tip="Authority${c.where ? ` in ${esc(c.where)}` : ''}, lost at once">${ICON.authority}−${Math.round(c.authority * 100)}%</i>`);
  if (need > 0) out.push(`<small class="need">Need $${need} more</small>`);
  else if (c.note) out.push(`<small>${c.note}</small>`);
  return `<span class="costs">${out.join('')}</span>`;
}
