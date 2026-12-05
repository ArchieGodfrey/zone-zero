import { dailyChallenge, todayIso } from '../map/daily.ts';
import { DEFAULT_MILES, MILE_OPTIONS, paramsFor, scenarioKey, type MapSpec } from '../map/loader.ts';
import { SCENARIOS } from '../map/scenarios.ts';
import type { MapEntry } from '../map/types.ts';
import { esc } from './dom.ts';
import { bestScore } from './records.ts';

const PREVIOUS_DAYS = 7;
const COUNTDOWN_MS = 30_000;

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return todayIso(d);
}

function untilMidnight(): string {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const mins = Math.max(1, Math.round((midnight.getTime() - now.getTime()) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
}

const pretty = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

const best = (key: string) => {
  const b = bestScore(key);
  return b !== undefined ? `<span class="best">Best <b>${b.toLocaleString()}</b></span>` : '<span class="best none">Not yet played</span>';
};

/**
 * The landing page: today's daily city front and centre, three hand-made scenarios beneath it,
 * and the last week of dailies and a custom location tucked into sub-menus.
 */
export function showMenu(root: HTMLElement, bundled: MapEntry[], start: (spec: MapSpec) => void): void {
  const today = todayIso();
  const daily = dailyChallenge(today);
  const available = new Set(bundled.map((m) => m.id));
  const SIZE_LABEL: Record<number, string> = { 0.25: 'Small', 0.5: 'Medium', 0.75: 'Large', 1: 'Huge (slow on older machines)' };
  const miles = MILE_OPTIONS.map((m) => `<option value="${m}" ${m === DEFAULT_MILES ? 'selected' : ''}>${SIZE_LABEL[m]}: ${m} mile radius</option>`).join('');
  const scenarios = SCENARIOS.filter((s) => available.has(s.id))
    .map(
      (s) => `<button class="scenario" data-scenario="${esc(s.id)}">
        <span class="difficulty d-${s.difficulty.toLowerCase()}">${s.difficulty}</span>
        <b>${esc(s.title)}</b><span class="place">${esc(s.place)}</span>
        <p>${esc(s.blurb)}</p>${best(scenarioKey(s.id))}</button>`,
    )
    .join('');
  const previous = Array.from({ length: PREVIOUS_DAYS }, (_, k) => daysAgo(k + 1))
    .map((date) => {
      const d = dailyChallenge(date);
      return `<button class="past-day" data-date="${date}"><span class="when">${esc(pretty(date))}</span><b>${esc(d.city.name)}</b>${best(date)}</button>`;
    })
    .join('');

  root.hidden = false;
  root.innerHTML = `
    <div class="landing">
      <header class="masthead">
        <h1>ZONE ZERO</h1>
        <p>The city has fallen. Take it back, street by street.</p>
      </header>

      <section class="daily">
        <div class="stripe" aria-hidden="true"></div>
        <span class="kicker">Daily city · ${esc(pretty(today))}</span>
        <h2>${esc(daily.city.name)}</h2>
        <p>The same streets, the same survivors and the same dead for everyone today.</p>
        <div class="meta">${best(today)}<span class="next">A new city in <b data-countdown>${untilMidnight()}</b></span></div>
        <button class="primary deploy" data-daily>Head out <kbd>Enter</kbd></button>
      </section>

      ${scenarios ? `<section class="scenarios"><h3>Scenarios</h3><div class="row">${scenarios}</div></section>` : ''}

      <section class="more">
        <details>
          <summary>Previous days</summary>
          <div class="past">${previous}</div>
        </details>
        <details>
          <summary>Custom location</summary>
          <form data-search>
            <input name="q" placeholder="UK postcode, town, or lat, lon" required autocomplete="off" />
            <select name="miles">${miles}</select>
            <button class="primary">Head out</button>
          </form>
          <p class="hint">Streets download live from OpenStreetMap. A bigger city has more to find and more to hold, and takes longer to load.</p>
        </details>
      </section>

      <footer>Map data © OpenStreetMap contributors</footer>
    </div>`;

  const go = (spec: MapSpec) => {
    window.removeEventListener('keydown', onKey);
    start(spec);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !(e.target instanceof HTMLInputElement)) go({ kind: 'daily', date: today });
  };
  window.addEventListener('keydown', onKey);
  root.querySelector('[data-daily]')?.addEventListener('click', () => go({ kind: 'daily', date: today }));
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-scenario]')) {
    b.addEventListener('click', () => go({ kind: 'bundled', id: b.dataset.scenario ?? '' }));
  }
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-date]')) {
    b.addEventListener('click', () => go({ kind: 'daily', date: b.dataset.date ?? today }));
  }
  root.querySelector<HTMLFormElement>('[data-search]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = new FormData(e.target as HTMLFormElement);
    go({ kind: 'search', query: String(form.get('q')).trim(), miles: Number(form.get('miles')) });
  });
  const countdown = root.querySelector<HTMLElement>('[data-countdown]');
  const timer = window.setInterval(() => {
    if (!countdown?.isConnected) return window.clearInterval(timer);
    countdown.textContent = untilMidnight();
  }, COUNTDOWN_MS);
}

export function navigate(spec: MapSpec): void {
  location.search = paramsFor(spec).toString();
}
