import { CLOSE_ZOOM } from './agents.ts';
import { CanvasTexture, LinearFilter, Sprite, SpriteMaterial, type Object3D, type Raycaster } from 'three';
import type { World } from '../game/core/world.ts';

const CANVAS_W = 512;
const CANVAS_H = 150;
/** The compact sign: the name alone. */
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
  tone: 'quiet' | 'cases' | 'sealed' | 'cured';
  selected: boolean;
  /** Something is going on: cases, a measure in force, authority running low. Such signs show first. */
  active: boolean;
  /** Authority in the district, 0 to 1: the name turns amber, then red, as panic comes nearer. */
  trust: number;
  /** What is known there, each shown as an icon and a count. */
  sick: number;
  unwell: number;
  turned: number;
  /** The tested share infected, if it has been tested. */
  tested: number | null;
  /** Quarantined, or quarantining, shown by a padlock. */
  sealed: boolean;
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
      const key = `${s.name}|${s.tone}|${s.selected}|${nameColour(s.trust)}|${s.sick}|${s.unwell}|${s.turned}|${s.tested}|${s.sealed}`;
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

/** The name's colour: plain while authority holds, amber then red as panic comes nearer. */
function nameColour(trust: number): string {
  return trust >= TRUST.steady ? '#ecebe1' : trust >= TRUST.low ? TRUST.warn : TRUST.danger;
}

/** The compact sign: the name, edged in the district's state. */
function drawChip(canvas: HTMLCanvasElement, s: NameSign): void {
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, CANVAS_W, CHIP_H);
  g.font = '700 50px "Barlow Condensed", sans-serif';
  const w = Math.min(CANVAS_W - 8, g.measureText(s.name.toUpperCase()).width + 36);
  const x0 = (CANVAS_W - w) / 2;
  g.fillStyle = 'rgba(14,16,15,0.7)';
  g.strokeStyle = s.tone === 'quiet' ? 'rgba(220,228,205,0.3)' : TONE[s.tone];
  g.lineWidth = s.tone === 'quiet' ? 2 : 4;
  g.beginPath();
  g.roundRect(x0, 10, w, CHIP_H - 20, 10);
  g.fill();
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = nameColour(s.trust);
  g.fillText(s.name.toUpperCase(), CANVAS_W / 2, CHIP_H / 2 + 1, CANVAS_W - 24);
}

type Icon = (g: CanvasRenderingContext2D, x: number, y: number) => void;

/** A filled circle with a mark in it, like the bubbles over homes. */
const badge =
  (fill: string, mark: string, ink = '#0e100f'): Icon =>
  (g, x, y) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, 15, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = ink;
    g.font = '800 24px Barlow, sans-serif';
    g.textAlign = 'center';
    g.fillText(mark, x, y + 1);
  };

const ICONS: Record<'sick' | 'unwell' | 'turned' | 'tested' | 'sealed' | 'cured', Icon> = {
  sick: badge(TONE.sealed, '!', '#ffffff'),
  unwell: badge('#3dff4a', '?'),
  cured: badge(TONE.cured, '✓'),
  // A skull: the dead.
  turned: (g, x, y) => {
    g.fillStyle = '#d9d4c7';
    g.beginPath();
    g.arc(x, y - 3, 13, 0, Math.PI * 2);
    g.fill();
    g.fillRect(x - 8, y + 4, 16, 10);
    g.fillStyle = '#0e100f';
    g.beginPath();
    g.arc(x - 5, y - 3, 3.5, 0, Math.PI * 2);
    g.arc(x + 5, y - 3, 3.5, 0, Math.PI * 2);
    g.fill();
  },
  // A test tube.
  tested: (g, x, y) => {
    g.strokeStyle = '#5fc8ff';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x - 6, y - 14);
    g.lineTo(x - 6, y + 8);
    g.arc(x, y + 8, 6, Math.PI, 0, true);
    g.lineTo(x + 6, y - 14);
    g.stroke();
  },
  // A padlock: quarantined.
  sealed: (g, x, y) => {
    g.strokeStyle = TONE.sealed;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(x, y - 5, 8, Math.PI, 0);
    g.stroke();
    g.fillStyle = TONE.sealed;
    g.fillRect(x - 12, y - 5, 24, 18);
  },
};

/** The full sign: the name, coloured by authority, over what is known there as icons and counts. */
function draw(canvas: HTMLCanvasElement, s: NameSign): void {
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const items: [Icon, string][] = [];
  if (s.sealed) items.push([ICONS.sealed, '']);
  if (s.tone === 'cured') items.push([ICONS.cured, '']);
  if (s.sick) items.push([ICONS.sick, String(s.sick)]);
  if (s.unwell) items.push([ICONS.unwell, String(s.unwell)]);
  if (s.turned) items.push([ICONS.turned, String(s.turned)]);
  if (s.tested !== null) items.push([ICONS.tested, `${Math.round(s.tested * 100)}%`]);
  g.font = '700 34px Barlow, sans-serif';
  const widths = items.map(([, t]) => 34 + (t ? g.measureText(t).width + 8 : 0));
  const rowW = widths.reduce((a, b) => a + b, 0) + Math.max(0, items.length - 1) * 18;
  g.font = '700 52px "Barlow Condensed", sans-serif';
  const nameW = g.measureText(s.name.toUpperCase()).width;
  const w = Math.min(CANVAS_W - 8, Math.max(nameW, rowW) + 40);
  const x0 = (CANVAS_W - w) / 2;
  g.fillStyle = 'rgba(14,16,15,0.7)';
  g.strokeStyle = s.tone === 'quiet' ? 'rgba(220,228,205,0.3)' : TONE[s.tone];
  g.lineWidth = s.tone === 'quiet' ? 2 : 3;
  g.beginPath();
  g.roundRect(x0, 10, w, items.length ? CANVAS_H - 20 : 86, 10);
  g.fill();
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = nameColour(s.trust);
  g.fillText(s.name.toUpperCase(), CANVAS_W / 2, 52, CANVAS_W - 24);
  let x = (CANVAS_W - rowW) / 2;
  items.forEach(([icon, text], k) => {
    icon(g, x + 17, 106);
    if (text) {
      g.font = '700 34px Barlow, sans-serif';
      g.textAlign = 'left';
      g.fillStyle = '#ecebe1';
      g.fillText(text, x + 42, 108);
    }
    x += widths[k] + 18;
  });
}
