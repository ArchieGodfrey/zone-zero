import type { Point } from './types.ts';

export type Severity = 'info' | 'good' | 'warn' | 'danger';

export interface GameEvent {
  seq: number;
  t: number;
  kind: string;
  severity: Severity;
  text: string;
  x?: number;
  y?: number;
  /** The district it happened in, when there is one. */
  district?: number;
}

const KEEP = 300;

/** Everything that happened, newest last, for the log and the toasts. */
export class EventLog {
  readonly entries: GameEvent[] = [];
  private seq = 0;

  add(t: number, kind: string, severity: Severity, text: string, at?: Point, district?: number): GameEvent {
    const e: GameEvent = { seq: ++this.seq, t, kind, severity, text, x: at?.x, y: at?.y, district };
    this.entries.push(e);
    if (this.entries.length > KEEP) this.entries.splice(0, this.entries.length - KEEP);
    return e;
  }

  get latestSeq(): number {
    return this.seq;
  }
}
