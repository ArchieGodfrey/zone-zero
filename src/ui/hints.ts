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

const TOUCH = matchMedia('(pointer: coarse)').matches;

/** Taught the first time each comes up, instead of all at once in the tour. */
const HINTS: Hint[] = [
  {
    id: 'alerts',
    target: '#cycle',
    title: 'Keeping track',
    body: `These chips count alerts, hordes, your units, shelters and finds. ${TOUCH ? 'Tap one for a list' : 'Hover one for a list; Tab jumps between them'}.`,
    when: (sim) => sim.world.status === 'running' && sim.world.t > 20,
  },
  {
    id: 'plan',
    target: '#plan',
    title: 'Planned, not yet paid',
    body: 'What you place waits here. Confirm to pay for it all and send the crews out; remove anything you changed your mind about.',
    when: () => document.getElementById('plan')?.hidden === false,
  },
  {
    id: 'secure',
    title: 'Securing buildings',
    body: 'Select a squad and click a public building: it goes in and clears it. A secured building in a neighbouring ward lets you annex that ward. Each kind teaches something; facilities (✚ ⚔ 📡 ⛽) hold more.',
    when: (sim) => sim.world.status === 'running' && sim.world.t > 120 && sim.world.squads.length > 0,
  },
  {
    id: 'panic',
    target: '#panic-toggle',
    title: 'Panic',
    body: 'Frightened people run, crowd shelters and flee the zone. Fear is local: each ward has its own compliance, lowered by what happens there and by orders given there.',
    when: (sim) => sim.world.panic > 30,
  },
  {
    id: 'unlock',
    target: '[data-story="capabilities"]',
    title: 'Something new',
    body: 'You have earned a new capability. Capabilities (K) lists everything there is to earn and how.',
    when: (sim) => sim.world.events.entries.some((e) => e.kind === 'unlock'),
  },
  {
    id: 'wave',
    target: '[data-story="virus"]',
    title: "Tonight's wave",
    body: 'Its route is drawn on the map: barricades turn it into a lane your gun nests cover. Click a gun nest or watchtower to upgrade it along one of three paths. The Virus tab shows what the waves are becoming.',
    when: (sim) => sim.world.forecasts.some((f) => f.kind === 'horde' && f.announced && !f.done),
  },
  {
    id: 'policies',
    target: '[data-story="policies"]',
    title: 'Policies',
    body: 'Authority also buys policies: four trees, each leaning towards a way to win. Later policies open as you hold more wards.',
    when: (sim) => sim.world.authority >= 35 && sim.world.status === 'running',
  },
  {
    id: 'night',
    title: 'Night',
    body: 'Zombies are faster and roam towards lit, occupied homes. New nests break out in the fog, and the virus changes. Lights and watchtowers keep your view.',
    when: (sim) => sim.world.nightfallsSeen > 0,
  },
  {
    id: 'forecast',
    target: '#mission',
    title: 'Coming up',
    body: 'Some events are announced hours ahead and marked on the map. Use the time to get ready on that side of the city.',
    when: (sim) => sim.world.forecasts.some((f) => f.announced && !f.done),
  },
  {
    id: 'army',
    target: '[data-story="army"]',
    title: 'Politics',
    body: 'The neighbouring councils each want something. Meet their requests for favour, which buys convoys and loaned squads, and brings the relief column sooner. Authority also buys Army powers.',
    when: (sim) => sim.world.stage >= 1,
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
