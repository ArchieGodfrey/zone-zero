import { CanvasTexture, LinearFilter, Sprite, SpriteMaterial, type Object3D, type Raycaster } from 'three';
import type { World } from '../game/core/world.ts';
import { isLab, labStatus } from '../game/features/cure/queries.ts';

const CANVAS_W = 384;
const CANVAS_H = 112;
const LIFT_M = 20;
/** On screen, a marker keeps to this many pixels wide. */
const SCREEN_PX = 170;
const TONE = { none: '#e8de34', working: '#7fd39a', stalled: '#ff4b55', overrun: '#ff4b55' } as const;
type Status = keyof typeof TONE;

/**
 * A marker over every hospital, standing in the world so it stays put as the map moves: where the
 * cure can be made, and how its lab is doing. Hidden until the first sample comes in.
 */
export class LabMarkers {
  private readonly sprites: Sprite[] = [];
  private readonly ids: number[] = [];
  private readonly keys: string[] = [];
  private zoom = -1;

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
      sprite.visible = false;
      sprite.userData.shelter = s.id;
      parent.add(sprite);
      this.sprites.push(sprite);
      this.ids.push(s.id);
      this.keys.push('');
    }
  }

  sync(w: World, zoom: number): void {
    // Labs matter once there is something to study.
    const show = w.cure.foundSeen + w.cure.killedSeen > 0 || w.cure.labs.length > 0;
    if (zoom !== this.zoom) {
      this.zoom = zoom;
      const width = SCREEN_PX / zoom;
      for (const s of this.sprites) s.scale.set(width, (width * CANVAS_H) / CANVAS_W, 1);
    }
    this.sprites.forEach((sprite, k) => {
      sprite.visible = show;
      if (!show) return;
      const s = w.city.shelters[this.ids[k]];
      const status: Status = s.overrun ? 'overrun' : isLab(w, s) ? (labStatus(w, s) ? 'stalled' : 'working') : 'none';
      const key = `${s.name}|${status}`;
      if (key === this.keys[k]) return;
      this.keys[k] = key;
      draw(sprite.material.map as CanvasTexture, s.name, status);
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
  g.fillStyle = 'rgba(14,16,15,0.88)';
  g.strokeStyle = '#e05570';
  g.lineWidth = 4;
  g.beginPath();
  g.roundRect(4, 4, CANVAS_W - 8, CANVAS_H - 24, 10);
  g.fill();
  g.stroke();
  // A little stalk down to the roof.
  g.fillStyle = '#e05570';
  g.fillRect(CANVAS_W / 2 - 3, CANVAS_H - 22, 6, 20);
  g.font = '700 44px sans-serif';
  g.textBaseline = 'middle';
  g.fillText('✚', 18, 46);
  g.fillStyle = '#ecebe1';
  g.font = '600 30px Barlow, sans-serif';
  g.fillText(name, 70, 32, CANVAS_W - 84);
  g.fillStyle = TONE[status];
  g.font = '500 26px Barlow, sans-serif';
  g.fillText(status === 'none' ? 'Open a lab here' : status === 'working' ? 'Lab working' : status === 'stalled' ? 'Lab stalled' : 'Overrun', 70, 64, CANVAS_W - 84);
  texture.needsUpdate = true;
}
