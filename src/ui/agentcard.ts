import { isHealthy, isSymptomatic } from '../sim/civilians.ts';
import { CREW, ZOMBIE } from '../sim/config.ts';
import { workFor } from '../sim/logistics.ts';
import { panicBand } from '../sim/panic.ts';
import { occupiedHomeAt } from '../sim/homes.ts';
import { STRUCTURE_TEXT } from '../sim/structures.ts';
import { MUTATIONS } from '../sim/virus.ts';
import { inContact } from '../sim/recruit.ts';
import type { Civilian, Crew, World, Zombie } from '../sim/world.ts';
import { esc } from './dom.ts';

export type AgentSubject = { kind: 'civilian'; who: Civilian } | { kind: 'zombie'; who: Zombie } | { kind: 'crew'; who: Crew };

const REFRESH_MS = 250;
const LIFT_M = 2.6;
const GAP_PX = 14;

const FEELING = { calm: 'Calm', uneasy: 'Uneasy', panicked: 'Panicking', riot: 'Furious' } as const;

/**
 * A small card over a person or zombie the player clicked: what they are, what they're doing and
 * how they feel. It follows them, and closes when they die or slip out of sight.
 */
export class AgentCard {
  private readonly root: HTMLElement;
  private readonly world: World;
  private readonly toScreen: (x: number, y: number, z: number) => { x: number; y: number };
  private subject: AgentSubject | null = null;
  private refreshedAt = 0;
  private html = '';

  constructor(root: HTMLElement, world: World, toScreen: (x: number, y: number, z: number) => { x: number; y: number }) {
    this.root = root;
    this.world = world;
    this.toScreen = toScreen;
    root.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('[data-close]')) this.show(null);
    });
  }

  show(subject: AgentSubject | null): void {
    this.subject = subject;
    this.refreshedAt = 0;
    this.update();
  }

  update(): void {
    const s = this.subject;
    if (s && (s.who.dead || (s.kind !== 'crew' && !this.inSight(s)))) this.subject = null;
    const subject = this.subject;
    this.root.hidden = subject === null;
    if (!subject) return;
    const now = performance.now();
    if (now - this.refreshedAt > REFRESH_MS) {
      this.refreshedAt = now;
      const html = this.render(subject);
      if (html !== this.html) {
        this.html = html;
        this.root.innerHTML = html;
      }
    }
    const p = this.toScreen(subject.who.x, subject.who.y, LIFT_M);
    this.root.style.left = `${p.x}px`;
    this.root.style.top = `${p.y - GAP_PX}px`;
  }

  private inSight(s: AgentSubject): boolean {
    const w = this.world;
    if (s.kind === 'zombie') return s.who.visible;
    return w.visible[w.grid.cellAt(s.who.x, s.who.y)] === 1;
  }

  /** The card in the selection panel's own layout. */
  htmlFor(s: AgentSubject): string {
    if (s.who.dead) return '';
    const rows = s.kind === 'civilian' ? this.civilian(s.who) : s.kind === 'zombie' ? this.zombie(s.who) : this.crew(s.who);
    const invite =
      s.kind === 'civilian' && s.who.intent !== 'shelter'
        ? inContact(this.world, s.who)
          ? '<div class="actions"><button class="primary" data-invite-civ data-tip="They head for your nearest settlement with room">Ask them to join you</button></div>'
          : '<p class="hint">Get a unit close to talk to them, and they may join you.</p>'
        : '';
    return `<h2 class="${s.kind}">${rows.title}</h2><div class="sub">${s.kind === 'zombie' ? 'Infected' : s.kind === 'crew' ? 'Your unit' : 'Survivor'}</div>
      <dl>${rows.lines.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>${invite}`;
  }

  private render(s: AgentSubject): string {
    const rows = s.kind === 'civilian' ? this.civilian(s.who) : s.kind === 'zombie' ? this.zombie(s.who) : this.crew(s.who);
    return `<header><b class="${s.kind}">${rows.title}</b><button class="link" data-close aria-label="Close">✕</button></header>
      <dl>${rows.lines.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }

  private civilian(c: Civilian): { title: string; lines: [string, string][] } {
    const w = this.world;
    const shelter = c.targetShelter >= 0 ? w.shelters[c.targetShelter]?.name : undefined;
    const doing = {
      idle: 'Out on the street',
      errand: c.timer > 0 ? 'Inside the shops' : 'Off to the shops',
      home: 'Heading home',
      shelter: `Walking to ${shelter ?? 'the nearest open shelter'}`,
      evacuate: w.checkpoints.length > 0 ? 'Leaving through a checkpoint' : 'Leaving through the cordon',
      flee: 'Running from a zombie',
    }[c.intent];
    const symptomatic = isSymptomatic(c);
    const feeling = c.intent === 'flee' ? 'Terrified' : symptomatic ? 'Feverish and confused' : FEELING[panicBand(w.panic)];
    // A hidden carrier looks like anyone else: only symptoms give infection away.
    const health = symptomatic ? `Infected: will turn in ${Math.max(1, Math.ceil(c.incubation))} s` : 'Looks healthy';
    return {
      title: symptomatic ? 'Infected resident' : 'Resident',
      lines: [
        ['Doing', doing],
        ['Feeling', feeling],
        ['Health', health],
        ...(isHealthy(c) ? ([['Helps', 'Their eyes keep this street out of the fog']] as [string, string][]) : []),
      ],
    };
  }

  private zombie(z: Zombie): { title: string; lines: [string, string][] } {
    const w = this.world;
    const cell = w.grid.cellAt(z.x, z.y);
    const prey = w.civilians.some((c) => !c.dead && isHealthy(c) && Math.hypot(c.x - z.x, c.y - z.y) < ZOMBIE.lungeRange * 3);
    const shelterId = cell >= 0 ? w.doorOf[cell] : -1;
    const siren = w.structures.some((s) => s.kind === 'siren' && !s.dead && Math.hypot(s.x - z.x, s.y - z.y) < 500);
    const moving = Math.abs(z.vx) + Math.abs(z.vy) > 0.25;
    const doing = prey
      ? 'Chasing someone'
      : shelterId >= 0
        ? `Battering the doors of ${w.shelters[shelterId].name}`
        : occupiedHomeAt(w, cell)
          ? 'Breaking into a home'
          : siren && moving
            ? `Drawn by the ${STRUCTURE_TEXT.siren.name.toLowerCase()}`
            : moving
              ? 'Following the sound of people'
              : 'Standing still, listening';
    const strain = w.mutations.map((m) => MUTATIONS[m].name).join(', ');
    return {
      title: 'Zombie',
      lines: [
        ['Doing', doing],
        ['Wants', 'To bite: every bite infects'],
        ['Toughness', `${Math.max(1, Math.ceil(z.hp))} hit${z.hp > 1 ? 's' : ''} to put down`],
        ...(strain ? ([['Strain', strain]] as [string, string][]) : []),
      ],
    };
  }

  private crew(c: Crew): { title: string; lines: [string, string][] } {
    const w = this.world;
    const job = w.jobs.find((j) => j.id === c.jobId);
    const what = !job
      ? ''
      : job.kind === 'barricade'
        ? 'a barricade'
        : job.kind === 'checkpoint'
          ? 'a checkpoint'
          : job.kind === 'firebreak'
            ? 'a firebreak'
            : `a ${STRUCTURE_TEXT[job.kind].name.toLowerCase()}`;
    const doing = {
      idle: 'Waiting at base for orders',
      travel: `Walking out to build ${what}`,
      work: job ? `Building ${what} (${Math.round((1 - job.work / workFor(job.kind)) * 100)}%)` : 'Building',
      return: 'Returning to base',
    }[c.state];
    return {
      title: 'Work crew',
      lines: [
        ['Doing', doing],
        ['Feeling', c.hp < CREW.hp ? 'Shaken: they have been attacked' : 'Steady'],
        ['Health', `${c.hp} / ${CREW.hp}`],
        ['Queue', `${w.jobs.length} order${w.jobs.length === 1 ? '' : 's'} waiting`],
      ],
    };
  }
}
