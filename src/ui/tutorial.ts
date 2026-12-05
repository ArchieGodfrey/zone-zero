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

const TOUCH = matchMedia('(pointer: coarse)').matches;

/** Kept short on purpose: everything else is taught by a hint the first time it matters. */
const STEPS: Step[] = [
  {
    title: 'Night is falling',
    body: 'An outbreak has started somewhere in the city, and the infected are heading for your command post. You hold one district; everything past its edge is under fog. Time is stopped until you begin.',
  },
  {
    title: 'Getting around',
    body: TOUCH
      ? 'Drag to pan, pinch to zoom, twist two fingers to rotate. Tap to select; tap the map again to send what you selected.'
      : 'Drag to pan and scroll to zoom. Right-drag to rotate and tilt. Click to select; click the map to send what you selected. Right-click lets go.',
  },
  {
    title: 'The red line',
    body: 'That is the route the infected will take to your command post, once they set off. Buildings pulsing red are on it: the dead break into each one with people inside before moving on.',
  },
  {
    target: '[data-tray="defences"]',
    title: 'Scout it first',
    body: 'Open Build, buy a patrol car from the Units tab and click the outbreak marker. When the car gets there it radios back how many infected there are and when they set off.',
  },
  {
    target: '[data-tool="area"]',
    title: 'Clear the way',
    body: 'Area circles the homes on the route; send them to a shelter. Their walk is drawn, orange if it crosses the red line.',
  },
  {
    title: 'Build',
    body: 'Defences, support buildings and units are in one menu. Placing is instant and is paid from the stores of the district you build in, shown top left.',
  },
  {
    title: 'Night and day',
    body: 'Nights run in real time. At dawn time stops: plan, build, and send exploration parties into the districts next to yours, then press Survive the night.',
  },
  {
    target: '[data-story="mission"]',
    title: 'Ways to win',
    body: 'Take every district and put out every outbreak, or find a hospital and research a cure. You lose if your command post falls.',
  },
  { target: '#briefing [data-begin]', title: 'Begin', body: `${TOUCH ? 'Tap Begin' : 'Press Begin, or Space,'} when you're ready. Tips will appear as new things come up.` },
];

/** A short guided tour for first-time players, spotlighting one part of the screen at a time. */
export class Tutorial {
  private readonly root: HTMLElement;
  private readonly ring = document.createElement('div');
  private readonly card = document.createElement('div');
  private index = -1;
  /** Replaying the tour brings the in-game hints back too. */
  onStart: () => void = () => {};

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
    this.onStart();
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
    // A target inside a scrolling panel (the briefing's Begin button on a short screen) is brought into view first.
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const box = el?.getBoundingClientRect();
    // Hidden elements have no size (most panels are fixed-position, so offsetParent can't tell).
    const onScreen = box && box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
    const rect = box && box.width > 0 && box.height > 0 && onScreen ? box : null;
    this.ring.hidden = !rect;
    this.root.classList.toggle('centred', !rect);
    const h = this.card.offsetHeight;
    const cardW = this.card.offsetWidth || CARD_W;
    if (!rect) {
      this.card.style.left = `${(window.innerWidth - cardW) / 2}px`;
      this.card.style.top = `${Math.max(EDGE_PX, (window.innerHeight - h) / 2)}px`;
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
    const left = Math.min(window.innerWidth - cardW - EDGE_PX, Math.max(EDGE_PX, rect.left + rect.width / 2 - cardW / 2));
    this.card.style.left = `${left}px`;
    this.card.style.top = `${Math.max(EDGE_PX, Math.min(window.innerHeight - h - EDGE_PX, top))}px`;
  }
}
