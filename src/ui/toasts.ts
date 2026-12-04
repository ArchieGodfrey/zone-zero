import type { GameEvent } from '../sim/events.ts';
import type { World } from '../sim/world.ts';
import { esc } from './dom.ts';
import { channelOf, incidentIcon, STYLE_VAR, styleOf, type IncidentStyle } from './incidents.ts';

const MAX_VISIBLE = 3;
const LIFETIME_MS = 7000;
const NEWS_LIFETIME_MS = 9000;
/** Incidents of the same kind this close together share one card, counting up. */
const MERGE_MS = 10_000;
const FEEDBACK_MS = 3200;
const FADE_MS = 300;

interface Card {
  el: HTMLElement;
  style: IncidentStyle;
  count: number;
  createdAt: number;
  expiresAt: number;
}

/**
 * The incident feed at the top centre: only what needs attention, one card per kind of incident
 * (repeats count up rather than stacking), each with the same icon and colour as its map pin.
 * Feedback on the player's own orders shows briefly above the dock; everything else is in the log.
 */
export class Toasts {
  private readonly container: HTMLElement;
  private readonly feedback: HTMLElement;
  private readonly onFocus: (x: number, y: number) => void;
  private cards: Card[] = [];
  private seq = 0;
  private feedbackUntil = 0;
  private readonly counted = new WeakMap<GameEvent, number>();

  constructor(container: HTMLElement, feedback: HTMLElement, onFocus: (x: number, y: number) => void) {
    this.container = container;
    this.feedback = feedback;
    this.onFocus = onFocus;
  }

  update(w: World): void {
    const now = performance.now();
    const fresh = [...w.events.since(this.seq)].filter((e) => e.seq > this.seq);
    this.seq = w.events.latestSeq;
    // A headline and the log entry behind it arrive together; the headline says it better.
    const newsAt = new Set(fresh.filter((e) => e.kind === 'news').map((e) => e.t));
    for (const e of fresh) {
      if (e.kind !== 'news' && e.severity !== 'news' && newsAt.has(e.t)) continue;
      const channel = channelOf(e);
      if (channel === 'incident') this.incident(e, now);
      else if (channel === 'feedback') this.say(e.text, now);
    }

    for (const card of this.cards) {
      if (now < card.expiresAt || card.el.classList.contains('leaving')) continue;
      card.el.classList.add('leaving');
      setTimeout(() => card.el.remove(), FADE_MS);
    }
    this.cards = this.cards.filter((c) => !c.el.classList.contains('leaving') || now < c.expiresAt + FADE_MS);
    this.feedback.classList.toggle('show', now < this.feedbackUntil);
  }

  private incident(e: GameEvent, now: number): void {
    // The log merges repeats into one event and bumps its count; only count what's new.
    const added = e.count - (this.counted.get(e) ?? 0);
    this.counted.set(e, e.count);
    if (added <= 0) return;
    const style = styleOf(e);
    const news = e.severity === 'news';
    const recent = this.cards.find((c) => c.style === style && !news && now - c.createdAt < MERGE_MS && !c.el.classList.contains('leaving'));
    if (recent) {
      recent.count += added;
      this.fill(recent.el, e, recent.count);
      recent.expiresAt = now + LIFETIME_MS;
      recent.el.classList.remove('bump');
      void recent.el.offsetWidth;
      recent.el.classList.add('bump');
      return;
    }
    const el = document.createElement('div');
    el.className = `toast ${news ? 'news' : e.severity}`;
    el.style.setProperty('--c', `var(${STYLE_VAR[style]})`);
    if (news) el.dataset.masthead = 'The Courier';
    this.fill(el, e, added);
    this.container.prepend(el);
    this.cards.unshift({ el, style, count: added, createdAt: now, expiresAt: now + (news ? NEWS_LIFETIME_MS : LIFETIME_MS) });
    for (const old of this.cards.slice(MAX_VISIBLE)) old.el.remove();
    this.cards = this.cards.slice(0, MAX_VISIBLE);
  }

  private fill(el: HTMLElement, e: GameEvent, count: number): void {
    const style = styleOf(e);
    const located = e.x !== undefined && e.y !== undefined;
    el.innerHTML = `<span class="mark">${incidentIcon(style)}</span><span class="text">${esc(e.text)}${count > 1 ? ` <b class="count">×${count}</b>` : ''}</span>${
      located ? '<span class="go" aria-hidden="true">›</span>' : ''
    }`;
    el.classList.toggle('locatable', located);
    el.onclick = located ? () => this.onFocus(e.x as number, e.y as number) : null;
  }

  private say(text: string, now: number): void {
    this.feedback.textContent = text;
    this.feedbackUntil = now + FEEDBACK_MS;
  }
}
