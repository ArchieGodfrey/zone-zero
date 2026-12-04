export type Severity = 'info' | 'good' | 'warn' | 'danger' | 'news';

export type EventKind =
  | 'outbreak'
  | 'breach'
  | 'barricade-broken'
  | 'squad-overrun'
  | 'squad-deployed'
  | 'shelter-attacked'
  | 'shelter-overrun'
  | 'shelter-outbreak'
  | 'shelter-full'
  | 'home-breached'
  | 'directive'
  | 'supply'
  | 'checkpoint'
  | 'starving'
  | 'stage-cleared'
  | 'stage-started'
  | 'run-won'
  | 'run-lost'
  | 'news'
  /** Press coverage of events, rather than of government orders: log only. */
  | 'headline'
  | 'mutation'
  | 'find'
  | 'army'
  | 'nightfall'
  | 'review'
  | 'unlock'
  | 'secured'
  | 'plan'
  | 'setpiece'
  | 'info';

export interface GameEvent {
  /** Bumped whenever the event is created or merged into, so readers can poll for changes. */
  seq: number;
  t: number;
  kind: EventKind;
  severity: Severity;
  text: string;
  count: number;
  x?: number;
  y?: number;
}

const MERGE_WINDOW_S = 4;
const LIMIT = 120;

export class EventLog {
  readonly entries: GameEvent[] = [];
  private seq = 0;

  emit(t: number, kind: EventKind, severity: Severity, text: string, at?: { x: number; y: number }): void {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i];
      if (t - e.t > MERGE_WINDOW_S) break;
      if (e.kind === kind && e.text === text) {
        e.count++;
        e.t = t;
        e.seq = ++this.seq;
        if (at) {
          e.x = at.x;
          e.y = at.y;
        }
        return;
      }
    }
    this.entries.push({ seq: ++this.seq, t, kind, severity, text, count: 1, ...(at ? { x: at.x, y: at.y } : {}) });
    if (this.entries.length > LIMIT) this.entries.shift();
  }

  since(seq: number): GameEvent[] {
    return this.entries.filter((e) => e.seq > seq);
  }

  get latestSeq(): number {
    return this.seq;
  }
}
