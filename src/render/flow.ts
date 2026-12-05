import { isSymptomatic } from '../sim/civilians.ts';
import type { World } from '../sim/world.ts';
import { INTENT_COLOR } from './palette.ts';
import type { Sketch } from './sketch.ts';

const BUCKET_M = 14;
/** Seconds for a bucket to settle on a new flow: long enough that single walkers don't make it twitch. */
const SETTLE_S = 1.6;
const MOVING = 0.25;
/** Below this smoothed headcount a bucket isn't drawn, and well below it, forgotten. */
const SHOW_AT = 1.5;
const FORGET_AT = 0.05;
const MIN_WIDTH_M = 5;
const MAX_WIDTH_M = 10;
const ARM_M = 1.6;
/** Chevrons drift along the flow at this share of walking speed, so the stream reads as moving. */
const DRIFT = 0.8;

interface Bucket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  n: number;
  r: number;
  g: number;
  b: number;
}

/**
 * Road-wide flow indicators: people moving the same way are pooled into buckets along the
 * street, smoothed over a second or two, and drawn as a band of drifting chevrons whose width is
 * how many are moving and whose colour is where they are going. A lone walker draws nothing.
 */
export class FlowLines {
  private readonly buckets = new Map<number, Bucket>();

  update(w: World, dtS: number): void {
    const k = 1 - Math.exp(-Math.max(0, dtS) / SETTLE_S);
    const now = new Map<number, Bucket>();
    const cols = Math.ceil(w.map.size / BUCKET_M) + 1;
    for (const c of w.civilians) {
      if (c.dead || c.intent === 'idle' || Math.abs(c.vx) + Math.abs(c.vy) <= MOVING) continue;
      if (w.visible[w.grid.cellAt(c.x, c.y)] !== 1) continue;
      const key = Math.floor(c.y / BUCKET_M) * cols + Math.floor(c.x / BUCKET_M);
      const colour = INTENT_COLOR[isSymptomatic(c) ? 'symptomatic' : c.intent];
      const b = now.get(key) ?? { x: 0, y: 0, vx: 0, vy: 0, n: 0, r: 0, g: 0, b: 0 };
      b.x += c.x;
      b.y += c.y;
      b.vx += c.vx;
      b.vy += c.vy;
      b.n++;
      b.r += (colour >> 16) & 255;
      b.g += (colour >> 8) & 255;
      b.b += colour & 255;
      now.set(key, b);
    }
    for (const [key, t] of now) {
      const b = this.buckets.get(key);
      const target = { x: t.x / t.n, y: t.y / t.n, vx: t.vx / t.n, vy: t.vy / t.n, n: t.n, r: t.r / t.n, g: t.g / t.n, b: t.b / t.n };
      if (!b) {
        this.buckets.set(key, { ...target, n: t.n * k });
        continue;
      }
      blend(b, target, k);
    }
    for (const [key, b] of this.buckets) {
      if (now.has(key)) continue;
      b.n -= b.n * k;
      if (b.n < FORGET_AT) this.buckets.delete(key);
    }
  }

  draw(s: Sketch, nowS: number): void {
    for (const b of this.buckets.values()) {
      if (b.n < SHOW_AT) continue;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed < MOVING) continue;
      const ux = b.vx / speed;
      const uy = b.vy / speed;
      const half = Math.min(MAX_WIDTH_M, MIN_WIDTH_M + b.n * 0.6) / 2;
      const colour = (Math.round(b.r) << 16) | (Math.round(b.g) << 8) | Math.round(b.b);
      const strength = Math.min(1, (b.n - SHOW_AT) / 4 + 0.35);
      // Two chevrons per bucket, drifting forward and fading in and out at the bucket's edges.
      for (let i = 0; i < 2; i++) {
        const phase = (nowS * speed * DRIFT + i * (BUCKET_M / 2)) % BUCKET_M;
        const along = phase - BUCKET_M / 2;
        const fade = Math.sin((Math.PI * phase) / BUCKET_M);
        const tipX = b.x + ux * along;
        const tipY = b.y + uy * along;
        const backX = tipX - ux * half * 0.8;
        const backY = tipY - uy * half * 0.8;
        const alpha = 0.85 * strength * fade;
        s.segment(backX - uy * half, backY + ux * half, tipX, tipY, 0.35, ARM_M, colour, alpha);
        s.segment(backX + uy * half, backY - ux * half, tipX, tipY, 0.35, ARM_M, colour, alpha);
      }
    }
  }
}

function blend(b: Bucket, t: Bucket, k: number): void {
  b.x += (t.x - b.x) * k;
  b.y += (t.y - b.y) * k;
  b.vx += (t.vx - b.vx) * k;
  b.vy += (t.vy - b.vy) * k;
  b.n += (t.n - b.n) * k;
  b.r += (t.r - b.r) * k;
  b.g += (t.g - b.g) * k;
  b.b += (t.b - b.b) * k;
}
