import type { Sim } from '../sim/sim.ts';
import { esc } from './dom.ts';

const SEEN_KEY = 'zone-zero:hints-seen';
const CHECK_MS = 1000;
/** Quiet time after one hint is dismissed before the next can show. */
const GAP_MS = 8000;

interface Hint {
  id: string;
  /** Spotlit while the hint is up. */
  target?: string;
  title: string;
  body: string;
  when: (sim: Sim) => boolean;
}


/** Taught the first time each comes up, instead of all at once in the tour. */
const HINTS: Hint[] = [
  {
    id: 'evacuate',
    title: 'Empty the red buildings',
    body: 'The buildings pulsing red are where tonight\'s dead will go first. Click one and Evacuate it: people in a shelter are safer than people in a home, but a shelter that falls loses them all.',
    when: (sim) => sim.world.phase === 'day' && sim.world.stage === 0,
  },
  {
    id: 'siren',
    target: '[data-tray="defences"]',
    title: 'Pull them where you want them',
    body: 'A siren draws every zombie in earshot towards it for a minute after nightfall. Put gun nests around it.',
    when: (sim) => sim.world.phase === 'day' && sim.world.stage >= 1,
  },
];

/**
 * One-off coaching cards that appear the first time something matters, beside what they talk
 * about. Never blocks the game; each is shown once per player.
 */
export class Hints {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private readonly seen: Set<string>;
  private current: Hint | null = null;
  private checkedAt = 0;
  private quietUntil = 0;

  constructor(root: HTMLElement, sim: Sim) {
    this.root = root;
    this.sim = sim;
    this.seen = new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[]);
    root.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-dismiss]')) this.dismiss();
    });
  }

  /** Forgets which hints were shown, for a replayed tour. */
  reset(): void {
    localStorage.removeItem(SEEN_KEY);
    this.seen.clear();
  }

  update(blocked: boolean): void {
    const now = performance.now();
    if (now - this.checkedAt < CHECK_MS) return;
    this.checkedAt = now;
    if (this.current) {
      this.spotlight(true);
      return;
    }
    if (blocked || now < this.quietUntil || this.sim.world.status !== 'running') return;
    const next = HINTS.find((h) => !this.seen.has(h.id) && h.when(this.sim));
    if (next) this.show(next);
  }

  private show(h: Hint): void {
    this.current = h;
    this.root.hidden = false;
    this.root.innerHTML = `<span class="kicker">Tip</span><h3>${esc(h.title)}</h3><p>${esc(h.body)}</p>
      <button class="primary" data-dismiss>Got it</button>`;
    this.spotlight(true);
  }

  private dismiss(): void {
    if (!this.current) return;
    this.spotlight(false);
    this.seen.add(this.current.id);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...this.seen]));
    this.current = null;
    this.root.hidden = true;
    this.quietUntil = performance.now() + GAP_MS;
  }

  private spotlight(on: boolean): void {
    const target = this.current?.target ? document.querySelector<HTMLElement>(this.current.target) : null;
    for (const el of document.querySelectorAll('.hinted')) if (el !== target || !on) el.classList.remove('hinted');
    if (on && target) target.classList.add('hinted');
  }
}
