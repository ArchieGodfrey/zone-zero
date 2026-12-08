import { CLOSE_ZOOM } from './agents.ts';
import { CanvasTexture, LinearFilter, Sprite, SpriteMaterial, type Object3D, type Raycaster } from 'three';
import type { World } from '../game/core/world.ts';

const CANVAS_W = 512;
const CANVAS_H = 204;
/** A district's sign is this wide on the ground, in metres, scaled to the district within bounds. */
const WIDTH_M = [70, 170] as const;
const LIFT_M = 6;
/** Signs stay anchored in the world but keep to this many pixels wide on screen, so they neither swamp a close view nor vanish far out. */
const SCREEN_PX = [170, 300] as const;

export interface NameSign {
  name: string;
  detail: string;
  tone: 'quiet' | 'cases' | 'sealed' | 'cured';
  selected: boolean;
  /** Trust in the district, 0 to 1, shown as a bar along the foot of the sign, and what is written on it. */
  trust: number;
  trustText: string;
}

/** Trust at or above `steady` reads as fine, below `low` as danger. */
const TRUST = { steady: 0.5, low: 0.3, good: '#7fd39a', warn: '#f0a04b', danger: '#ff4b55' };

const TONE: Record<NameSign['tone'], string> = { quiet: '#a9ab9c', cases: '#f0a04b', sealed: '#ff4b55', cured: '#7fd39a' };

/**
 * District names as signs standing in the world at each district's middle: they stay put on the
 * map as it pans and grow and shrink with it. Each shows its district's state.
 */
export class DistrictNames {
  private readonly sprites: Sprite[] = [];
  private readonly canvases: HTMLCanvasElement[] = [];
  private readonly keys: string[] = [];
  private readonly widths: number[] = [];
  private zoom = -1;

  constructor(parent: Object3D, w: World) {
    for (const d of w.city.districts) {
      const canvas = document.createElement('canvas');
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      const texture = new CanvasTexture(canvas);
      texture.minFilter = LinearFilter;
      const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
      const width = Math.min(WIDTH_M[1], Math.max(WIDTH_M[0], Math.sqrt(d.cells) * 3 * 0.45));
      this.widths.push(width);
      sprite.position.set(d.x, LIFT_M, d.y);
      sprite.renderOrder = 950;
      sprite.userData.district = d.id;
      parent.add(sprite);
      this.sprites.push(sprite);
      this.canvases.push(canvas);
      this.keys.push('');
    }
  }

  /** Sizes the signs for the camera's zoom (pixels per metre). */
  scaleFor(zoom: number): void {
    if (zoom === this.zoom) return;
    this.zoom = zoom;
    const close = zoom >= CLOSE_ZOOM;
    this.sprites.forEach((sprite, k) => {
      sprite.visible = !close;
      const width = Math.min(SCREEN_PX[1] / zoom, Math.max(SCREEN_PX[0] / zoom, this.widths[k]));
      sprite.scale.set(width, (width * CANVAS_H) / CANVAS_W, 1);
    });
  }

  sync(signs: NameSign[]): void {
    signs.forEach((s, k) => {
      const key = `${s.name}|${s.detail}|${s.tone}|${s.selected}|${Math.round(s.trust * 50)}|${s.trustText}`;
      if (key === this.keys[k]) return;
      this.keys[k] = key;
      draw(this.canvases[k], s);
      (this.sprites[k].material.map as CanvasTexture).needsUpdate = true;
    });
  }

  /** The district whose sign is under a ray, if any. */
  pick(ray: Raycaster): number | undefined {
    const hit = ray.intersectObjects(this.sprites.filter((s) => s.visible), false)[0];
    return hit ? (hit.object.userData.district as number) : undefined;
  }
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
  // Trust as a bar with its level, and how fast the measures here wear it down, written across it.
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
