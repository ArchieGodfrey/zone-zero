import { CLOSE_ZOOM } from './agents.ts';
import { CanvasTexture, LinearFilter, Sprite, SpriteMaterial, type Object3D, type Raycaster } from 'three';
import type { World } from '../game/core/world.ts';

const CANVAS_W = 512;
const CANVAS_H = 204;
/** The compact sign: the name alone over a thin authority line. */
const CHIP_H = 92;
const LIFT_M = 6;
/** A full sign is this many pixels wide on screen, within the district's own width. */
const FULL_PX = [160, 220] as const;
/** A name chip is this many pixels wide, within the district's own width. */
const CHIP_PX = [64, 130] as const;
/** On screen, a district with something going on gets its full sign once it is this wide; a quiet one shows its name once it is this wide. */
const FULL_FROM_PX = 200;
const NAME_FROM_PX = 110;
/** Smaller than this on screen, a district shows no name at all unless it is sealed or hovered: its bubbles say more. */
const ANY_FROM_PX = 80;
/** Signs overlapping more than this share of the smaller one: the less pressing gives way. */
const OVERLAP = 0.25;

export interface NameSign {
  name: string;
  detail: string;
  tone: 'quiet' | 'cases' | 'sealed' | 'cured';
  selected: boolean;
  /** Something is going on: cases, a measure in force, authority running low. Such signs show first. */
  active: boolean;
  /** Authority in the district, 0 to 1, shown as a bar along the foot of the sign, and what is written on it. */
  trust: number;
  trustText: string;
}

/** Authority at or above `steady` reads as fine, below `low` as danger. */
const TRUST = { steady: 0.5, low: 0.3, good: '#7fd39a', warn: '#f0a04b', danger: '#ff4b55' };

const TONE: Record<NameSign['tone'], string> = { quiet: '#a9ab9c', cases: '#f0a04b', sealed: '#ff4b55', cured: '#7fd39a' };

type Mode = 'full' | 'chip' | 'hidden';

/**
 * District names as signs standing in the world at each district's middle. How much each shows
 * follows how big its district is on screen: far out, a name chip, and only where something is
 * going on; closer, the full sign with what is known and the district's authority. The selected
 * district's sign gives way to its card; the hovered one always shows, and where signs overlap the
 * less pressing gives way.
 */
export class DistrictNames {
  private readonly sprites: Sprite[] = [];
  private readonly full: CanvasTexture[] = [];
  private readonly chips: CanvasTexture[] = [];
  private readonly keys: string[] = [];
  /** Each district's span on the ground, in metres. */
  private readonly spans: number[] = [];
  private signs: NameSign[] = [];

  constructor(parent: Object3D, w: World) {
    for (const d of w.city.districts) {
      const full = texture(CANVAS_H);
      const chip = texture(CHIP_H);
      const sprite = new Sprite(new SpriteMaterial({ map: full, transparent: true, depthTest: false, depthWrite: false }));
      this.spans.push(Math.sqrt(d.cells) * 3);
      sprite.position.set(d.x, LIFT_M, d.y);
      sprite.renderOrder = 950;
      sprite.userData.district = d.id;
      parent.add(sprite);
      this.sprites.push(sprite);
      this.full.push(full);
      this.chips.push(chip);
      this.keys.push('');
    }
  }

  /**
   * Lays the signs out for the view: how much each shows, how big, and which give way where they
   * overlap. `zoom` is pixels per metre; `hovered` the district under the pointer.
   */
  layout(zoom: number, hovered: number | null, toScreen: (x: number, y: number) => { x: number; y: number }): void {
    const close = zoom >= CLOSE_ZOOM;
    const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const order = this.sprites.map((_, k) => k).sort((a, b) => this.rank(b, hovered) - this.rank(a, hovered));
    for (const k of order) {
      const sprite = this.sprites[k];
      const s = this.signs[k];
      const span = this.spans[k] * zoom;
      const mode: Mode =
        close || !s || s.selected ? 'hidden'
        : k === hovered ? (span >= FULL_FROM_PX ? 'full' : 'chip')
        : span < ANY_FROM_PX && s.tone !== 'sealed' ? 'hidden'
        : s.active ? (span >= FULL_FROM_PX ? 'full' : 'chip')
        : span >= NAME_FROM_PX ? 'chip' : 'hidden';
      if (mode === 'hidden') {
        sprite.visible = false;
        continue;
      }
      const px = mode === 'full' ? clamp(span * 0.8, ...FULL_PX) : clamp(span * 0.8, ...CHIP_PX);
      const h = (px * (mode === 'full' ? CANVAS_H : CHIP_H)) / CANVAS_W;
      const at = toScreen(sprite.position.x, sprite.position.z);
      const box = { x0: at.x - px / 2, y0: at.y - h / 2, x1: at.x + px / 2, y1: at.y + h / 2 };
      const pinned = k === hovered;
      if (!pinned && placed.some((o) => overlap(o, box) > OVERLAP * Math.min(area(o), area(box)))) {
        sprite.visible = false;
        continue;
      }
      placed.push(box);
      sprite.visible = true;
      const map = mode === 'full' ? this.full[k] : this.chips[k];
      if (sprite.material.map !== map) {
        sprite.material.map = map;
        sprite.material.needsUpdate = true;
      }
      sprite.scale.set(px / zoom, h / zoom, 1);
    }
  }

  /** How pressing a sign is: the selected, then the hovered, then the worst off. */
  private rank(k: number, hovered: number | null): number {
    const s = this.signs[k];
    if (!s) return 0;
    if (s.selected) return 100;
    if (k === hovered) return 90;
    const tone = { sealed: 3, cases: 2, cured: 1, quiet: 0 }[s.tone];
    return (s.active ? 10 : 0) + tone * 2 + (1 - s.trust);
  }

  sync(signs: NameSign[]): void {
    this.signs = signs;
    signs.forEach((s, k) => {
      const key = `${s.name}|${s.detail}|${s.tone}|${s.selected}|${Math.round(s.trust * 50)}|${s.trustText}`;
      if (key === this.keys[k]) return;
      this.keys[k] = key;
      draw(this.full[k].image as HTMLCanvasElement, s);
      drawChip(this.chips[k].image as HTMLCanvasElement, s);
      this.full[k].needsUpdate = true;
      this.chips[k].needsUpdate = true;
    });
  }

  /** The district whose sign is under a ray, if any. */
  pick(ray: Raycaster): number | undefined {
    const hit = ray.intersectObjects(this.sprites.filter((s) => s.visible), false)[0];
    return hit ? (hit.object.userData.district as number) : undefined;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
type Box = { x0: number; y0: number; x1: number; y1: number };
const area = (b: Box) => (b.x1 - b.x0) * (b.y1 - b.y0);
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

function texture(height: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = height;
  const t = new CanvasTexture(canvas);
  t.minFilter = LinearFilter;
  return t;
}

/** The compact sign: the name, edged in the district's state, over a thin authority line. */
function drawChip(canvas: HTMLCanvasElement, s: NameSign): void {
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, CANVAS_W, CHIP_H);
  g.font = '700 50px "Barlow Condensed", sans-serif';
  const w = Math.min(CANVAS_W - 8, g.measureText(s.name.toUpperCase()).width + 36);
  const x0 = (CANVAS_W - w) / 2;
  g.fillStyle = s.selected ? 'rgba(14,16,15,0.92)' : 'rgba(14,16,15,0.68)';
  g.strokeStyle = s.tone === 'quiet' ? 'rgba(220,228,205,0.3)' : TONE[s.tone];
  g.lineWidth = s.tone === 'quiet' ? 2 : 4;
  g.beginPath();
  g.roundRect(x0, 6, w, CHIP_H - 12, 10);
  g.fill();
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ecebe1';
  g.fillText(s.name.toUpperCase(), CANVAS_W / 2, CHIP_H / 2 - 4, CANVAS_W - 24);
  const barW = w - 28;
  g.fillStyle = 'rgba(220,228,205,0.18)';
  g.fillRect(x0 + 14, CHIP_H - 22, barW, 6);
  g.fillStyle = s.trust >= TRUST.steady ? TRUST.good : s.trust >= TRUST.low ? TRUST.warn : TRUST.danger;
  g.fillRect(x0 + 14, CHIP_H - 22, barW * Math.max(0.04, Math.min(1, s.trust)), 6);
}

function draw(canvas: HTMLCanvasElement, s: NameSign): void {
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, CANVAS_W, CANVAS_H);
  g.font = '700 52px "Barlow Condensed", sans-serif';
  const nameW = g.measureText(s.name.toUpperCase()).width;
  g.font = '500 34px Barlow, sans-serif';
  const detailW = g.measureText(s.detail).width;
  const w = Math.min(CANVAS_W - 8, Math.max(nameW, detailW) + 40);
  const x0 = (CANVAS_W - w) / 2;
  g.fillStyle = s.selected ? 'rgba(14,16,15,0.92)' : 'rgba(14,16,15,0.7)';
  g.strokeStyle = s.selected ? '#e8de34' : s.tone === 'sealed' ? TONE.sealed : 'rgba(220,228,205,0.3)';
  g.lineWidth = s.selected ? 4 : 2;
  g.beginPath();
  g.roundRect(x0, 10, w, CANVAS_H - 20, 10);
  g.fill();
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ecebe1';
  g.font = '700 52px "Barlow Condensed", sans-serif';
  g.fillText(s.name.toUpperCase(), CANVAS_W / 2, 52, CANVAS_W - 24);
  g.fillStyle = TONE[s.tone];
  g.font = '500 34px Barlow, sans-serif';
  g.fillText(s.detail, CANVAS_W / 2, 100, CANVAS_W - 24);
  // Authority as a bar, with its level and what the district earns written across it.
  const barX = x0 + 18;
  const barW = w - 36;
  const barY = 128;
  const barH = 46;
  g.fillStyle = 'rgba(220,228,205,0.14)';
  g.beginPath();
  g.roundRect(barX, barY, barW, barH, 8);
  g.fill();
  g.fillStyle = s.trust >= TRUST.steady ? TRUST.good : s.trust >= TRUST.low ? TRUST.warn : TRUST.danger;
  g.globalAlpha = 0.75;
  g.beginPath();
  g.roundRect(barX, barY, Math.max(16, barW * Math.max(0, Math.min(1, s.trust))), barH, 8);
  g.fill();
  g.globalAlpha = 1;
  g.font = '700 36px Barlow, sans-serif';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(14,16,15,0.85)';
  g.strokeText(s.trustText, CANVAS_W / 2, barY + barH / 2 + 1, barW - 12);
  g.fillStyle = '#ffffff';
  g.fillText(s.trustText, CANVAS_W / 2, barY + barH / 2 + 1, barW - 12);
}
