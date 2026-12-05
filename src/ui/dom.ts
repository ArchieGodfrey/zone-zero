export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

export const percent = (share: number) => `${Math.round(share * 100)}%`;

/** Sets an element's HTML only when it changed, so hover and focus inside it survive refreshes. */
export function render(root: HTMLElement, html: string): void {
  if (root.innerHTML !== html) root.innerHTML = html;
}
