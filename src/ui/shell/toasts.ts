import type { World } from '../../game/core/world.ts';
import type { GameEvent } from '../../game/core/events.ts';
import { esc } from '../dom.ts';

const SHOW_MS = 5000;
const NEWS_MS = 10000;
const MAX = 4;
/** Break-ins come thick and fast once hordes form: one card per district this often at most; the log has every one. */
const DISTRICT_GAP_MS = 60000;

/** Danger and good news as cards at the top of the screen; everything else stays in the log. */
export class Toasts {
  private readonly root: HTMLElement;
  private seen = 0;
  private readonly districtAt = new Map<number, number>();
  private world: World | null = null;
  onFocus: (x: number, y: number) => void = () => {};
  /** Where an alert with no place on the map takes you, by its kind. */
  onOpen: (kind: string) => void = () => {};
  /** Sends a response team to a district; false if it could not go. */
  onSendSquad: (district: number) => boolean = () => false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('.toast');
      if (!card) return;
      if ((e.target as HTMLElement).closest('[data-send]')) {
        if (this.onSendSquad(Number(card.dataset.district))) card.remove();
        return;
      }
      if (card.dataset.x !== undefined) this.onFocus(Number(card.dataset.x), Number(card.dataset.y));
      else this.onOpen(card.dataset.kind ?? '');
    });
  }

  update(w: World): void {
    this.world = w;
    // Before the run begins, the briefing over the first cases says it all.
    if (w.status === 'briefing') {
      this.seen = w.events.latestSeq;
      return;
    }
    const fresh = w.events.entries.filter((e) => e.seq > this.seen);
    if (fresh.length === 0) return;
    this.seen = w.events.latestSeq;
    for (const e of fresh) if (!e.quiet && (e.severity === 'danger' || e.severity === 'good' || e.kind === 'measure' || e.kind === 'breach' || e.kind === 'squad' || e.kind === 'breakout' || e.kind === 'scientist' || e.kind === 'test' || e.kind === 'hospitals')) this.show(e);
  }

  private show(e: GameEvent): void {
    let text = e.text;
    if (e.kind === 'breach' && this.world && e.x !== undefined && e.y !== undefined) {
      const w = this.world;
      const district = e.district ?? -1;
      if (performance.now() - (this.districtAt.get(district) ?? -Infinity) < DISTRICT_GAP_MS) return;
      this.districtAt.set(district, performance.now());
      if (district >= 0) text = `The dead are breaking into homes in ${w.city.districts[district].name}`;
    }
    const card = document.createElement('div');
    const news = e.kind === 'hospitals' && e.severity === 'good';
    card.className = `toast ${news ? 'news' : e.severity}`;
    if (e.x !== undefined) {
      card.dataset.x = String(e.x);
      card.dataset.y = String(e.y);
    }
    if (e.district !== undefined) card.dataset.district = String(e.district);
    card.dataset.kind = e.kind;
    card.innerHTML = news ? newspaper(text) : `<span>${esc(text)}</span>${e.kind === 'breach' && e.district !== undefined ? '<button data-send>Send a team by car</button>' : ''}`;
    this.root.prepend(card);
    while (this.root.children.length > MAX) this.root.lastElementChild?.remove();
    setTimeout(() => card.remove(), news ? NEWS_MS : SHOW_MS);
  }
}

/** The first sentence as the headline, the rest beneath it. */
function newspaper(text: string): string {
  const cut = text.indexOf('. ');
  const head = cut < 0 ? text : text.slice(0, cut);
  const rest = cut < 0 ? '' : text.slice(cut + 2);
  return `<span class="masthead">The Courier · Special edition</span><b class="headline">${esc(head)}</b>${rest ? `<span class="standfirst">${esc(rest)}</span>` : ''}`;
}
