import { isKnownCase } from '../game/features/city/queries.ts';
import { CanvasTexture, LinearFilter, Sprite, SpriteMaterial, type Object3D, type Raycaster } from 'three';
import type { World } from '../game/core/world.ts';
import { COLOR, toCss } from './palette.ts';
import { awaitingAction } from '../game/features/scientists/queries.ts';

const CANVAS = 96;
/** On screen, a bubble keeps to this many pixels across, so it reads at any zoom. */
const SCREEN_PX = 30;
const METRES_PER_LEVEL = 3.2;
const ABOVE_ROOF_M = 3;

type Kind = 'unwell' | 'known';

function material(kind: Kind): SpriteMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS;
  canvas.height = CANVAS;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  const colour = toCss(kind === 'known' ? COLOR.sick : COLOR.unwell);
  const r = CANVAS * 0.36;
  // A round bubble with a point down to the roof.
  g.fillStyle = colour;
  g.strokeStyle = 'rgba(14,16,15,0.9)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(CANVAS / 2, r + 6, r, 0, Math.PI * 2);
  g.moveTo(CANVAS / 2 - 12, r * 2);
  g.lineTo(CANVAS / 2, CANVAS - 4);
  g.lineTo(CANVAS / 2 + 12, r * 2);
  g.fill();
  g.stroke();
  g.fillStyle = '#0e100f';
  g.font = '800 44px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(kind === 'known' ? '!' : '?', CANVAS / 2, r + 8);
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearFilter;
  return new SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
}

/**
 * A bubble over every home that wants something from you and has not had it: green for the
 * unwell nobody has confirmed, red for known cases. It goes once a scientist or a squad is sent.
 * Clicking one opens that home.
 */
export class Bubbles {
  private readonly parent: Object3D;
  private readonly materials: Record<Kind, SpriteMaterial> = { unwell: material('unwell'), known: material('known') };
  private readonly pool: Sprite[] = [];

  constructor(parent: Object3D) {
    this.parent = parent;
  }

  sync(w: World, zoom: number): void {
    const size = SCREEN_PX / zoom;
    let n = 0;
    for (const h of w.city.homes) {
      if (!awaitingAction(w, h)) continue;
      const sprite = this.sprite(n++);
      sprite.material = this.materials[isKnownCase(h) ? 'known' : 'unwell'];
      sprite.position.set(h.x, h.levels * METRES_PER_LEVEL + ABOVE_ROOF_M, h.y);
      sprite.scale.set(size, size, 1);
      sprite.userData.home = h.id;
      sprite.visible = true;
    }
    for (let k = n; k < this.pool.length; k++) this.pool[k].visible = false;
  }

  /** The home whose bubble is under a ray, if any. */
  pick(ray: Raycaster): number | undefined {
    const hit = ray.intersectObjects(this.pool.filter((s) => s.visible), false)[0];
    return hit ? (hit.object.userData.home as number) : undefined;
  }

  private sprite(k: number): Sprite {
    let s = this.pool[k];
    if (!s) {
      s = new Sprite(this.materials.unwell);
      s.center.set(0.5, 0);
      s.renderOrder = 956;
      this.parent.add(s);
      this.pool.push(s);
    }
    return s;
  }
}
