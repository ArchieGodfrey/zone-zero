import { CanvasTexture, LinearFilter, Sprite, SpriteMaterial, type Object3D, type Raycaster } from 'three';
import type { World } from '../game/core/world.ts';
import { isLab, labStatus } from '../game/features/cure/queries.ts';

const CANVAS_W = 384;
const CANVAS_H = 112;
const LIFT_M = 20;
/** On screen, a marker keeps to this many pixels wide; a hospital passed over keeps to a small sign. */
const SCREEN_PX = 170;
const SMALL_PX = 44;
/** Hospital red: vivid, apart from the orange-red of sick homes. */
const RED = '#ff2d55';
/** A destroyed hospital's marker. */
const GREY = '#7a7a7a';
const TONE = { none: '#e8de34', working: '#7fd39a', stalled: '#ff4b55', overrun: '#ff4b55' } as const;
type Status = keyof typeof TONE;

/**
 * A marker over every hospital, standing in the world so it stays put as the map moves: where the
 * cure can be made, and how its lab is doing. A small red-cross sign until the first samples come
 * in; then the full marker, until a hospital has been chosen, when those without a lab shrink back.
 */
export class LabMarkers {
  private readonly sprites: Sprite[] = [];
  private readonly ids: number[] = [];
  private readonly keys: string[] = [];
  private zoom = -1;
  /** A hospital has been picked out, or a lab opened: the rest step back. */
  private chosen = false;

  constructor(parent: Object3D, w: World) {
    for (const s of w.city.shelters) {
      if (s.kind !== 'hospital') continue;
      const canvas = document.createElement('canvas');
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      const texture = new CanvasTexture(canvas);
      texture.minFilter = LinearFilter;
      const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false }));
      sprite.center.set(0.5, 0);
      sprite.position.set(s.x, LIFT_M, s.y);
      sprite.renderOrder = 955;
      sprite.userData.shelter = s.id;
      parent.add(sprite);
      this.sprites.push(sprite);
      this.ids.push(s.id);
      this.keys.push('');
    }
  }

  sync(w: World, zoom: number, picked: number | null): void {
    // Every hospital shows its sign from the start; the full marker comes with the first samples.
    const studying = w.cure.announced || w.cure.labs.length > 0;
    if (picked !== null || w.cure.labs.length > 0) this.chosen = true;
    const resize = zoom !== this.zoom;
    this.zoom = zoom;
    this.sprites.forEach((sprite, k) => {
      sprite.visible = true;
      const s = w.city.shelters[this.ids[k]];
      const status: Status = s.overrun ? 'overrun' : isLab(w, s) ? (labStatus(w, s) ? 'stalled' : 'working') : 'none';
      // Destroyed hospitals keep the full marker, greyed, so the loss reads on the map.
      const small = status !== 'overrun' && (!studying || (this.chosen && status === 'none'));
      const key = `${s.name}|${status}|${small}`;
      if (key !== this.keys[k] || resize) {
        // The small sign is a square in the middle of the same canvas.
        const h = small ? SMALL_PX / zoom : ((SCREEN_PX / zoom) * CANVAS_H) / CANVAS_W;
        sprite.scale.set((h * CANVAS_W) / CANVAS_H, h, 1);
      }
      if (key === this.keys[k]) return;
      this.keys[k] = key;
      if (small) drawSmall(sprite.material.map as CanvasTexture);
      else draw(sprite.material.map as CanvasTexture, s.name, status);
    });
  }

  pick(ray: Raycaster): number | undefined {
    const hit = ray.intersectObjects(this.sprites.filter((s) => s.visible), false)[0];
    return hit ? (hit.object.userData.shelter as number) : undefined;
  }
}

function draw(texture: CanvasTexture, name: string, status: Status): void {
  const canvas = texture.image as HTMLCanvasElement;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const tone = status === 'overrun' ? GREY : RED;
  g.fillStyle = 'rgba(14,16,15,0.88)';
  g.strokeStyle = tone;
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(4, 4, CANVAS_W - 8, CANVAS_H - 24, 10);
  g.fill();
  g.stroke();
  // A little stalk down to the roof.
  g.fillStyle = tone;
  g.fillRect(CANVAS_W / 2 - 3, CANVAS_H - 22, 6, 20);
  badge(g, 12, 16, 52, tone);
  g.textBaseline = 'middle';
  g.fillStyle = '#ecebe1';
  g.font = '600 30px Barlow, sans-serif';
  g.fillText(name, 70, 32, CANVAS_W - 84);
  g.fillStyle = TONE[status];
  g.font = '500 26px Barlow, sans-serif';
  g.fillText(status === 'none' ? 'Open a lab here' : status === 'working' ? 'Lab working' : status === 'stalled' ? 'Lab stalled' : 'Destroyed', 70, 64, CANVAS_W - 84);
  texture.needsUpdate = true;
}

/** A hospital's sign on its own: the red badge with its white cross. */
function drawSmall(texture: CanvasTexture): void {
  const canvas = texture.image as HTMLCanvasElement;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.clearRect(0, 0, CANVAS_W, CANVAS_H);
  const size = CANVAS_H - 8;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.roundRect((CANVAS_W - size) / 2 - 4, 0, size + 8, size + 8, 18);
  g.fill();
  badge(g, (CANVAS_W - size) / 2, 4, size);
  texture.needsUpdate = true;
}

/** A red rounded square with a white cross. */
function badge(g: CanvasRenderingContext2D, x: number, y: number, size: number, colour = RED): void {
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(x, y, size, size, size * 0.18);
  g.fill();
  const arm = size * 0.2;
  const len = size * 0.64;
  g.fillStyle = '#ffffff';
  g.fillRect(x + (size - arm) / 2, y + (size - len) / 2, arm, len);
  g.fillRect(x + (size - len) / 2, y + (size - arm) / 2, len, arm);
}
