import type { World } from '../../game/core/world.ts';
import type { GameEvent, Severity } from '../../game/core/events.ts';
import { esc } from '../dom.ts';

const SHOW_MS = 5000;
/** With more waiting behind it, an alert makes way sooner. */
const BUSY_MS = 3200;
const NEWS_MS = 10000;
/** An incident stays up a good while for its answer, or until it settles; the log keeps it. */
const INCIDENT_MS = 15000;
/** A digest lists this many of its alerts; the rest are in the log. */
const DIGEST_LINES = 3;
/** Break-ins come thick and fast once hordes form: one alert per district this often at most; the log has every one. */
const DISTRICT_GAP_MS = 60000;

/** One alert waiting to show, or several alike folded into a digest. */
interface Alert {
  kind: string;
  severity: Severity;
  texts: string[];
  x?: number;
  y?: number;
  district?: number;
  news: boolean;
  /** It carries a button to act on: such alerts are never folded together. */
  action: boolean;
  /** The incident it asks about. */
  ref?: number;
}

/**
 * Danger and good news as one card at a time at the top of the screen; everything else stays in
 * the log. The rest wait their turn, danger first, and alerts alike that ask nothing of you fold
 * into one digest while they wait.
 */
export class Toasts {
  private readonly root: HTMLElement;
  private seen = 0;
  private readonly districtAt = new Map<number, number>();
  private readonly queue: Alert[] = [];
  private showing: Alert | null = null;
  private until = 0;
  onFocus: (x: number, y: number) => void = () => {};
  /** Where an alert with no place on the map takes you, by its kind. */
  onOpen: (kind: string) => void = () => {};
  /** Sends a response team to a district; false if it could not go. */
  onSendSquad: (district: number) => boolean = () => false;
  /** Holds the sick off, or screens, the departure at the station at a point; false if it could not. */
  onHold: (x: number, y: number) => boolean = () => false;
  onScreen: (x: number, y: number) => boolean = () => false;
  /** Answers an incident: act on it, or let it be. */
  onIncident: (id: number, act: boolean) => boolean = () => false;

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const a = this.showing;
      if (!a) return;
      const target = e.target as HTMLElement;
      if (target.closest('[data-dismiss]')) return this.next();
      const answer = target.closest<HTMLElement>('[data-answer]');
      if (answer) {
        if (a.ref !== undefined && this.onIncident(a.ref, answer.dataset.answer === 'act')) this.next();
        return;
      }
      if (target.closest('[data-screen]')) {
        if (a.x !== undefined && a.y !== undefined && this.onScreen(a.x, a.y)) this.next();
        return;
      }
      if (target.closest('[data-hold]')) {
        if (a.x !== undefined && a.y !== undefined && this.onHold(a.x, a.y)) this.next();
        return;
      }
      if (target.closest('[data-send]')) {
        if (a.district !== undefined && this.onSendSquad(a.district)) this.next();
        return;
      }
      if (a.x !== undefined && a.y !== undefined) this.onFocus(a.x, a.y);
      else this.onOpen(a.kind);
      this.next();
    });
  }

  /** Whether an incident still waits for an answer; set by the game each frame. */
  open: (id: number) => boolean = () => true;

  update(w: World): void {
    this.open = (id) => w.measures.incidents.some((i) => i.id === id);
    // Before the run begins, the briefing over the first cases says it all.
    if (w.status === 'briefing') {
      this.seen = w.events.latestSeq;
      return;
    }
    const fresh = w.events.entries.filter((e) => e.seq > this.seen);
    if (fresh.length > 0) {
      this.seen = w.events.latestSeq;
      for (const e of fresh) if (!e.quiet && shown(e)) this.enqueue(w, e);
    }
    const now = performance.now();
    const settled = this.showing?.kind === 'incident' && this.showing.ref !== undefined && !this.open(this.showing.ref);
    if (this.showing && now < this.until && !settled) return;
    if (this.showing || this.queue.length > 0) this.next();
  }

  private enqueue(w: World, e: GameEvent): void {
    let text = e.text;
    if (e.kind === 'breach' && e.x !== undefined && e.y !== undefined) {
      const district = e.district ?? -1;
      if (performance.now() - (this.districtAt.get(district) ?? -Infinity) < DISTRICT_GAP_MS) return;
      this.districtAt.set(district, performance.now());
      if (district >= 0) text = `The dead are breaking into homes in ${w.city.districts[district].name}`;
    }
    const news = e.kind === 'hospitals' && e.severity === 'good';
    const action = (e.kind === 'breach' && e.district !== undefined) || e.kind === 'boarding' || e.kind === 'incident';
    if (!news && !action) {
      const alike = this.queue.find((a) => !a.news && !a.action && a.kind === e.kind && a.severity === e.severity);
      if (alike) {
        alike.texts.push(text);
        // The digest takes you to the latest of them.
        if (e.x !== undefined) Object.assign(alike, { x: e.x, y: e.y, district: e.district });
        return;
      }
    }
    const alert: Alert = { kind: e.kind, severity: e.severity, texts: [text], x: e.x, y: e.y, district: e.district, news, action, ref: e.ref };
    // Danger goes ahead of anything less pressing still waiting.
    const behind = e.severity === 'danger' || news ? this.queue.findIndex((a) => a.severity !== 'danger' && !a.news) : -1;
    if (behind >= 0) this.queue.splice(behind, 0, alert);
    else this.queue.push(alert);
  }

  private next(): void {
    this.showing = this.queue.shift() ?? null;
    // An incident settled while it waited in line has nothing left to ask.
    while (this.showing?.kind === 'incident' && this.showing.ref !== undefined && !this.open(this.showing.ref)) this.showing = this.queue.shift() ?? null;
    this.root.replaceChildren();
    if (!this.showing) return;
    const a = this.showing;
    this.until = performance.now() + (a.news ? NEWS_MS : a.kind === 'incident' ? INCIDENT_MS : this.queue.length > 0 ? BUSY_MS : SHOW_MS);
    const card = document.createElement('div');
    card.className = `toast ${a.news ? 'news' : a.severity}`;
    const more = this.queue.length > 0 ? `<em class="queued" data-tip="Alerts waiting">+${this.queue.length}</em>` : '';
    const close = `<button class="dismiss" data-dismiss aria-label="Next alert">×</button>`;
    if (a.news) card.innerHTML = newspaper(a.texts[0]);
    else if (a.kind === 'incident') {
      const supplies = a.texts[0].includes('Send supplies');
      card.innerHTML = `<span>${esc(a.texts[0])}</span><button data-answer="act">${supplies ? 'Send supplies' : 'Break it up'}</button><button data-answer="leave">${supplies ? 'Let them manage' : 'Let it be'}</button>${more}${close}`;
    } else if (a.texts.length === 1) card.innerHTML = `<span>${esc(a.texts[0])}</span>${a.kind === 'boarding' ? `<button data-screen>Screen it</button>${a.texts[0].includes('visibly sick') ? '<button data-hold>Hold the sick</button>' : ''}` : a.action ? '<button data-send>Send a team by car</button>' : ''}${more}${close}`;
    else {
      const latest = a.texts.slice(-DIGEST_LINES).reverse();
      const rest = a.texts.length - latest.length;
      card.innerHTML = `<div class="digest"><b>${a.texts.length} updates</b><ul>${latest.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>${rest ? `<small>and ${rest} more in the log</small>` : ''}</div>${more}${close}`;
    }
    this.root.append(card);
  }
}

function shown(e: GameEvent): boolean {
  // Mutations are called out under the top bar's mutations readout instead.
  if (e.kind === 'virus') return false;
  return e.severity === 'danger' || e.severity === 'good' || ['incident', 'measure', 'breach', 'squad', 'breakout', 'scientist', 'test', 'hospitals', 'station'].includes(e.kind);
}

/** The first sentence as the headline, the rest beneath it. */
function newspaper(text: string): string {
  const cut = text.indexOf('. ');
  const head = cut < 0 ? text : text.slice(0, cut);
  const rest = cut < 0 ? '' : text.slice(cut + 2);
  return `<span class="masthead">The Courier · Special edition</span><b class="headline">${esc(head)}</b>${rest ? `<span class="standfirst">${esc(rest)}</span>` : ''}`;
}
