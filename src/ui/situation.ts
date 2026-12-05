import { ALERT_COLOR, toCss } from '../render/palette.ts';
import { HOME } from '../sim/config.ts';
import { squadMaxHp } from '../sim/squads.ts';
import { EQUIPMENT_TEXT } from '../sim/exploration.ts';
import { headcount, maxHp } from '../sim/shelters.ts';
import type { Sim } from '../sim/sim.ts';
import { RESOURCES } from '../sim/types.ts';
import type { InfoSubject } from './controls.ts';
import { esc } from './dom.ts';

const REFRESH_MS = 300;

interface Report {
  title: string;
  colour: string;
  body: string;
  advice: string[];
}

/**
 * The situation report: what an alert or find on the map means, with live numbers and what the
 * player can do about it. Opens when an alert ring or find marker is clicked.
 */
export class SituationPanel {
  private readonly root: HTMLElement;
  private readonly sim: Sim;
  private subject: InfoSubject | null = null;
  private html = '';
  private refreshedAt = 0;

  constructor(root: HTMLElement, sim: Sim, onFocus: (x: number, y: number) => void) {
    this.root = root;
    this.sim = sim;
    root.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (button?.dataset.close !== undefined) this.close();
      else if (button?.dataset.focus !== undefined && this.subject) {
        const at = this.subject.kind === 'alert' ? this.subject.alert : this.subject.find;
        onFocus(at.x, at.y);
      }
    });
  }

  show(subject: InfoSubject): void {
    this.subject = subject;
    this.refreshedAt = 0;
    this.update();
  }

  close(): void {
    this.subject = null;
    this.update();
  }

  update(): void {
    const now = performance.now();
    if (this.subject && now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const report = this.subject ? this.report(this.subject) : null;
    this.root.hidden = report === null;
    const html = report
      ? `<header><span class="dot" style="background:${report.colour}"></span><h2>${esc(report.title)}</h2>
          <button class="link" data-close data-tip="Close the report">✕</button></header>
        <p>${report.body}</p>
        <h3>What you can do</h3>
        <ul>${report.advice.map((a) => `<li>${a}</li>`).join('')}</ul>
        <button data-focus data-tip="Fly the camera to it">Go there</button>`
      : '';
    if (html !== this.html) {
      this.html = html;
      this.root.innerHTML = html;
    }
  }

  /** The report in the selection panel's own layout, or '' once it no longer applies. */
  htmlFor(subject: InfoSubject): string {
    const report = this.report(subject);
    if (!report) return '';
    return `<h2><span class="dot" style="background:${report.colour}"></span>${esc(report.title)}</h2>
      <div class="sub">${subject.kind === 'find' ? 'Find' : 'Alert'}</div>
      <p>${report.body}</p>
      <h3>What you can do</h3>
      <ul class="advice">${report.advice.map((a) => `<li>${a}</li>`).join('')}</ul>
      <div class="actions"><button data-focus data-tip="Fly the camera to it">Go there</button></div>`;
  }

  private report(subject: InfoSubject): Report | null {
    const w = this.sim.world;
    if (subject.kind === 'find') {
      const f = subject.find;
      if (f.collected) return null;
      const where = esc(w.places.describe(f.x, f.y));
      const collect = 'Select a squad and click next to the marker, or use Gather. It collects the find when it gets within 10 m.';
      if (f.kind === 'equipment' && f.equipment) {
        const eq = EQUIPMENT_TEXT[f.equipment];
        return { title: eq.name, colour: '#7fd0f0', body: `Equipment left ${where}: ${esc(eq.effect)}.`, advice: [collect] };
      }
      const what = RESOURCES.filter((r) => f.cache[r]).map((r) => `<b>${f.cache[r]} ${r}</b>`).join(' and ');
      return { title: 'Abandoned supplies', colour: '#f0b94a', body: `${what} left ${where}. They stay here until one of your squads picks them up.`, advice: [collect] };
    }

    const a = subject.alert;
    const colour = toCss(ALERT_COLOR[a.kind]);
    const where = esc(w.places.describe(a.x, a.y));
    switch (a.kind) {
      case 'outbreak':
        return {
          title: 'Outbreak',
          colour,
          body: `Attacks ${where}. The infected here will spread it to anyone they reach, and some residents nearby may already be carrying it without knowing.`,
          advice: [
            '<b>Shift+drag</b> around the area and choose <b>Stay at home</b> so nobody wanders into it.',
            'Send squads: select them, then <b>click</b> here. They hunt anything within their patrol radius.',
            'A settlement that <b>screens</b> arrivals catches carriers at the door.',
          ],
        };
      case 'shelter': {
        const s = a.shelterId !== undefined ? w.shelters[a.shelterId] : undefined;
        if (!s) return null;
        return {
          title: `${s.name} under attack`,
          colour,
          body: s.overrun
            ? 'This shelter has fallen. Zombies are still around its doors.'
            : `<b>${Math.ceil(s.hp)} / ${Math.round(maxHp(w, s))} HP</b> with <b>${headcount(s)}</b> people inside. If its doors give way, about half of them turn and the rest flee into the street.`,
          advice: [
            'Send squads to its doors (select, then <b>right-click</b> beside it).',
            'Click the building to <b>reinforce walls</b>, <b>arm guards</b> or <b>repair</b> it.',
            'Stop sending more people here until it is safe again.',
          ],
        };
      }
      case 'home':
        return {
          title: a.count && a.count > 1 ? `${a.count} homes under attack` : 'Home under attack',
          colour,
          body: `Zombies are breaking into occupied homes ${where}. When a door gives way, about a third of the people inside turn (up to ${HOME.maxBreachZombies}) and the rest run into the street.`,
          advice: [
            '<b>Invite</b> the residents: send a unit to them, then they walk to your nearest settlement.',
            'Send squads to clear the street.',
            'Staying at home is only safe away from the infected; homes are quiet but weak.',
          ],
        };
      case 'horde':
        return {
          title: 'Zombies at the door',
          colour,
          body: `About <b>${a.count ?? 0}</b> zombies are gathering close to one of your settlements. If they reach its doors they will try to break in.`,
          advice: [
            '<b>Barricade</b> the streets between them and the settlement (Build menu, then drag a line).',
            'Send squads to meet them before they reach the doors.',
            'Keep people indoors there until it is over.',
          ],
        };
      case 'squad': {
        const s = w.squads.find((q) => q.id === a.squadId);
        return {
          title: 'Squad in trouble',
          colour,
          body: s
            ? `This squad has <b>${s.hp} / ${squadMaxHp(s)} HP</b> and is still being attacked. If it is overrun, its soldiers turn.`
            : 'This squad was overrun.',
          advice: ['Select it and <b>right-click</b> somewhere safer to pull it back.', 'Send another squad to help it.'],
        };
      }
      case 'barricade':
        return {
          title: 'Barricade under attack',
          colour,
          body: `Zombies are bashing through a barricade ${where}. They only break barricades when going round would take too long.`,
          advice: ['Add a second line behind it.', 'Fire stations repair barricades within 90 m.', 'Post a squad within range of it.'],
        };
    }
  }
}
