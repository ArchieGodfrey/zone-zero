import type { World } from '../../game/core/world.ts';
import { isClear } from '../../game/features/infection/queries.ts';
import { esc } from '../dom.ts';

const CHECK_MS = 500;
/** The sick-home hint waits until the player has had a moment with the first one. */
const SCIENTIST_AFTER_S = 25;

interface Hint {
  id: string;
  title: string;
  text: string;
  district?: number;
  home?: number;
}

/**
 * One-off teaching cards, each shown once a game when its moment first comes: the play they teach
 * is quarantine and test, lift the quarantine once clean, test where people come in from outside,
 * and send scientists to sick homes for samples.
 */
export class Hints {
  private readonly root: HTMLElement;
  private readonly shown = new Set<string>();
  private readonly queue: Hint[] = [];
  private current: Hint | null = null;
  private checkedAt = 0;
  onDistrict: (id: number) => void = () => {};
  onHome: (id: number) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
      if (!b || !this.current) return;
      if (b.dataset.show !== undefined) {
        if (this.current.home !== undefined) this.onHome(this.current.home);
        else if (this.current.district !== undefined) this.onDistrict(this.current.district);
      }
      this.current = null;
      this.next();
    });
  }

  update(w: World): void {
    if (w.status !== 'running') return;
    const now = performance.now();
    if (now - this.checkedAt < CHECK_MS) return;
    this.checkedAt = now;
    const origin = w.infection.origin.district;
    if (origin >= 0) {
      this.offer({
        id: 'first-report',
        title: 'Contain it, then find it',
        text: `People have fallen sick in ${w.city.districts[origin].name}. Quarantine the district so it cannot spread, and test it: amber people are unwell, green are known cases, and testing isolates them and finds the cases nobody can see yet.`,
        district: origin,
      });
    }
    const clean = w.city.districts.find((d) => w.measures.byDistrict[d.id].quarantine && isClear(w, d));
    if (clean) {
      this.offer({
        id: 'clean-test',
        title: 'Clean: lift the quarantine',
        text: `Testing in ${clean.name} came back clean. A quarantine costs authority and wears trust down while it runs: lift it before people start breaking out.`,
        district: clean.id,
      });
    }
    const line = w.transport.arrivals > 0 ? w.transport.lines[0] : undefined;
    if (line) {
      this.offer({
        id: 'first-arrival',
        title: 'People come in from outside',
        text: 'Trains and buses bring people into the city, and some carry it without knowing. Test the districts with stations and stops.',
        district: line.district,
      });
    }
    const sickHome = w.t > SCIENTIST_AFTER_S ? w.city.homes.find((h) => h.ill.length > 0 && !h.breached) : undefined;
    if (sickHome) {
      this.offer({
        id: 'sick-home',
        title: 'Sample the sick',
        text: 'Homes with sick people show amber (unwell) or green (confirmed). Open one to send a scientist for samples: the labs need them for the cure, and to learn how long the sick have left.',
        home: sickHome.id,
      });
    }
  }

  private offer(h: Hint): void {
    if (this.shown.has(h.id)) return;
    this.shown.add(h.id);
    this.queue.push(h);
    if (!this.current) this.next();
  }

  private next(): void {
    this.current = this.queue.shift() ?? null;
    this.root.hidden = this.current === null;
    if (!this.current) return;
    const h = this.current;
    const target = h.home !== undefined ? 'Show me the home' : h.district !== undefined ? 'Show me' : '';
    this.root.innerHTML = `<b>${esc(h.title)}</b><p>${esc(h.text)}</p>
      <div class="hint-actions">${target ? `<button data-show class="primary">${target}</button>` : ''}<button data-ok>Got it</button></div>`;
  }
}
