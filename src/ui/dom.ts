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
