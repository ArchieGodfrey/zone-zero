import { esc } from './dom.ts';

const DONE_KEY = 'zone-zero:tutorial-done';
const GAP_PX = 14;
const EDGE_PX = 12;
const CARD_W = 340;

interface Step {
  /** Element to spotlight; none (or hidden) puts the card in the middle. */
  target?: string;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    title: 'Welcome, Director',
    body: "An outbreak has started in this city. There are three ways to win: hold until the Army's relief column arrives at dawn on day 4, wipe out every zombie and carrier, or research a cure and release it. You lose if 12 infected cross the cordon in one day, or the city falls below a quarter of its people.",
  },
  { target: '#briefing', title: "Today's briefing", body: "What's happened and where. Time is stopped until you begin, so plan first." },
  {
    title: 'Getting around',
    body: 'Drag to pan and scroll to zoom. Right-drag to rotate, and up or down to tilt between 3D and the flat map. Right-click to let go of whatever is selected.',
  },
  {
    target: '#panel',
    title: 'Your brief',
    body: "The Minister's request for today and your standing with the Army. Everything in a yellow-topped panel is the story; the rest is yours to run.",
  },
  {
    target: '#mission',
    title: 'Ways to win',
    body: 'How far along each route to victory is, and how close you are to losing. Capabilities (K) shows everything you can still unlock and how: secure buildings, earn standing, research, find equipment.',
  },
  {
    title: 'Orders to the public',
    body: 'Everyone stays at home unless you say otherwise. Shift+drag a circle to move one area to a shelter or out of the zone, or click a home. Keep it local: every order spreads fear.',
  },
  { target: '[data-tray="build"]', title: 'Build', body: 'Barricades, checkpoints and structures. A work crew walks out to build each one.' },
  { target: '[data-tray="units"]', title: 'Units', body: 'Squads, work crews and vehicles. Select a unit, then click the map to send it there.' },
  {
    target: '[data-tray="command"]',
    title: 'Command',
    body: 'Abilities and plans: broadcasts, curfews, fallback lines, corridors and more. Most start locked: each card says how to earn it.',
  },
  { target: '#resources', title: 'Supplies', body: 'Everything costs supplies. What you plan shows here before you confirm it with Enter.' },
  { target: '#cycle', title: "What's happening", body: 'Alerts, hordes, your units, shelters and finds. Hover one for a list; Tab jumps between them.' },
  { target: '#panic-toggle', title: 'Panic', body: 'Frightened people run, crowd shelters and flee the zone. Hover to see what is driving it.' },
  { target: '#briefing [data-begin]', title: 'Begin', body: "Press Begin, or Space, when you're ready. Good luck." },
];

/** A short guided tour for first-time players, spotlighting one part of the screen at a time. */
export class Tutorial {
  private readonly root: HTMLElement;
  private readonly ring = document.createElement('div');
  private readonly card = document.createElement('div');
  private index = -1;

  constructor(root: HTMLElement) {
    this.root = root;
    this.ring.className = 'tutorial-ring';
    this.card.className = 'tutorial-card';
    root.append(this.ring, this.card);
    this.card.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLButtonElement>('button')?.dataset.step;
      if (action === 'next') this.go(this.index + 1);
      else if (action === 'back') this.go(this.index - 1);
      else if (action === 'skip') this.finish();
    });
    window.addEventListener('resize', () => this.place());
    // While the tour is up the game waits: its shortcuts (Space, Enter to begin) are held back.
    window.addEventListener(
      'keydown',
      (e) => {
        if (this.index < 0) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key === 'Escape') this.finish();
        else if (e.key === 'Enter' || e.key === 'ArrowRight') this.go(this.index + 1);
        else if (e.key === 'ArrowLeft') this.go(this.index - 1);
      },
      true,
    );
  }

  /** Starts the tour if this player hasn't seen it. */
  offer(): void {
    if (localStorage.getItem(DONE_KEY) !== '1') this.start();
  }

  start(): void {
    this.root.hidden = false;
    this.go(0);
  }

  private finish(): void {
    localStorage.setItem(DONE_KEY, '1');
    this.index = -1;
    this.root.hidden = true;
  }

  private go(i: number): void {
    if (i >= STEPS.length) return this.finish();
    this.index = Math.max(0, i);
    const step = STEPS[this.index];
    const last = this.index === STEPS.length - 1;
    this.card.innerHTML = `<span class="kicker">${this.index + 1} / ${STEPS.length}</span>
      <h2>${esc(step.title)}</h2><p>${esc(step.body)}</p>
      <div class="tutorial-actions">
        <button class="link" data-step="skip">${last ? '' : 'Skip tour'}</button>
        ${this.index > 0 ? '<button data-step="back">Back</button>' : ''}
        <button class="primary" data-step="next">${last ? 'Got it' : 'Next'}</button>
      </div>`;
    this.place();
  }

  /** Rings the step's target and sets the card beside it (below if there's room, else above). */
  private place(): void {
    if (this.index < 0) return;
    const step = STEPS[this.index];
    const el = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    const box = el?.getBoundingClientRect();
    // Hidden elements have no size (most panels are fixed-position, so offsetParent can't tell).
    const rect = box && box.width > 0 && box.height > 0 ? box : null;
    this.ring.hidden = !rect;
    this.root.classList.toggle('centred', !rect);
    const h = this.card.offsetHeight;
    if (!rect) {
      this.card.style.left = `${(window.innerWidth - CARD_W) / 2}px`;
      this.card.style.top = `${(window.innerHeight - h) / 2}px`;
      return;
    }
    const pad = 6;
    Object.assign(this.ring.style, {
      left: `${rect.left - pad}px`,
      top: `${rect.top - pad}px`,
      width: `${rect.width + pad * 2}px`,
      height: `${rect.height + pad * 2}px`,
    });
    const below = rect.bottom + GAP_PX + h < window.innerHeight - EDGE_PX;
    const top = below ? rect.bottom + GAP_PX : rect.top - GAP_PX - h;
    const left = Math.min(window.innerWidth - CARD_W - EDGE_PX, Math.max(EDGE_PX, rect.left + rect.width / 2 - CARD_W / 2));
    this.card.style.left = `${left}px`;
    this.card.style.top = `${Math.max(EDGE_PX, top)}px`;
  }
}
