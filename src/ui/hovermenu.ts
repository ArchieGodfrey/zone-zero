import { esc } from './dom.ts';
import { incidentIcon, STYLE_VAR, type IncidentStyle } from './incidents.ts';

const REFRESH_MS = 400;
const HOVER_OPEN_MS = 110;
const HOVER_CLOSE_MS = 220;
const GAP_PX = 8;

export interface MenuRow {
  icon: IncidentStyle;
  label: string;
  detail: string;
  /** Right-aligned figure, e.g. a panic contribution. */
  value?: string;
  tone?: 'up' | 'down';
  pick?: () => void;
}

export interface MenuContent {
  title: string;
  rows: MenuRow[];
  empty: string;
}

/**
 * A list that drops from a trigger: hover to preview, click to pin. While one is pinned, hovering
 * another trigger previews that one and returns to the pinned list afterwards. Rows with an action
 * close the menu when picked.
 */
export class HoverMenu<K extends string> {
  private readonly root: HTMLElement;
  private readonly triggers: Map<K, HTMLElement>;
  private readonly content: (key: K) => MenuContent;
  private readonly place: 'above' | 'below';
  private pinned: K | null = null;
  private hovered: K | null = null;
  private shown: K | null = null;
  private rows: MenuRow[] = [];
  private html = '';
  private refreshedAt = 0;
  private openTimer = 0;
  private closeTimer = 0;
  /** Called when the player pins a trigger. */
  onPin: (key: K) => void = () => {};

  constructor(root: HTMLElement, triggers: Map<K, HTMLElement>, content: (key: K) => MenuContent, place: 'above' | 'below') {
    this.root = root;
    this.triggers = triggers;
    this.content = content;
    this.place = place;
    for (const [key, el] of triggers) {
      el.addEventListener('pointerenter', () => {
        clearTimeout(this.closeTimer);
        clearTimeout(this.openTimer);
        this.openTimer = window.setTimeout(() => this.setHovered(key), HOVER_OPEN_MS);
      });
      el.addEventListener('pointerleave', () => {
        clearTimeout(this.openTimer);
        this.leave();
      });
      el.addEventListener('click', () => {
        this.pinned = this.pinned === key ? null : key;
        this.hovered = null;
        if (this.pinned) this.onPin(this.pinned);
        this.refresh();
      });
    }
    root.addEventListener('pointerenter', () => clearTimeout(this.closeTimer));
    root.addEventListener('pointerleave', () => this.leave());
    root.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
      const pick = row ? this.rows[Number(row.dataset.row)]?.pick : undefined;
      if (!pick) return;
      pick();
      this.close();
    });
    window.addEventListener('pointerdown', (e) => {
      const t = e.target as Node;
      if (!this.shown || root.contains(t) || [...triggers.values()].some((el) => el.contains(t))) return;
      this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.shown) this.close();
    });
  }

  update(): void {
    if (!this.shown) return;
    const now = performance.now();
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    this.render();
  }

  close(): void {
    this.pinned = null;
    this.hovered = null;
    this.refresh();
  }

  private setHovered(key: K): void {
    this.hovered = key;
    this.refresh();
  }

  private leave(): void {
    clearTimeout(this.closeTimer);
    this.closeTimer = window.setTimeout(() => {
      this.hovered = null;
      this.refresh();
    }, HOVER_CLOSE_MS);
  }

  /** Shows the hovered trigger's list, else the pinned one's, else nothing. */
  private refresh(): void {
    const key = this.hovered ?? this.pinned;
    this.shown = key;
    for (const [k, el] of this.triggers) {
      el.classList.toggle('menu-open', k === key);
      el.classList.toggle('menu-pinned', k === this.pinned);
    }
    this.root.hidden = key === null;
    if (!key) return;
    this.html = '';
    this.render();
    const anchor = this.triggers.get(key);
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(GAP_PX, Math.min(window.innerWidth - this.root.offsetWidth - GAP_PX, rect.left + rect.width / 2 - this.root.offsetWidth / 2));
    this.root.style.left = `${left}px`;
    if (this.place === 'above') {
      this.root.style.top = 'auto';
      this.root.style.bottom = `${window.innerHeight - rect.top + GAP_PX}px`;
    } else {
      this.root.style.bottom = 'auto';
      this.root.style.top = `${rect.bottom + GAP_PX}px`;
    }
  }

  private render(): void {
    if (!this.shown) return;
    const c = this.content(this.shown);
    this.rows = c.rows;
    const items = c.rows
      .map(
        (r, i) => `<${r.pick ? 'button' : 'div'} class="menu-row${r.pick ? '' : ' static'}" data-row="${i}" style="--c: var(${STYLE_VAR[r.icon]})">
          <span class="mark">${incidentIcon(r.icon)}</span><span class="text"><b>${esc(r.label)}</b><small>${esc(r.detail)}</small></span>${
            r.value ? `<span class="value ${r.tone ?? ''}">${esc(r.value)}</span>` : ''
          }</${r.pick ? 'button' : 'div'}>`,
      )
      .join('');
    const html = `<header><h3>${esc(c.title)}</h3></header><div class="list">${items || `<p class="hint empty">${esc(c.empty)}</p>`}</div>`;
    if (html === this.html) return;
    this.html = html;
    this.root.innerHTML = html;
  }
}
