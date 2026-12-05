import { AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, Mesh, MeshBasicMaterial, RGBAFormat, type Object3D } from 'three';
import type { World } from '../game/core/world.ts';

/** The haze is worked out on a coarse grid of squares this many metres across. */
const SQUARE_M = 9;
const REFRESH_MS = 200;
const LIFT_M = 0.35;
/** How bright a square gets: the square root of its zombies, times this, out of 255. */
const GLOW_PER_ROOT = 70;
const COLOUR = [255, 40, 50] as const;

/**
 * A red haze over the ground wherever the dead gather, densest where most of them are: hordes read
 * as spreading stains at any zoom, and strongest zoomed out where single figures are too small.
 */
export class SwarmGlow {
  private readonly pixels: Uint8Array;
  private readonly texture: DataTexture;
  private readonly material: MeshBasicMaterial;
  private readonly size: number;
  private readonly counts: Float32Array;
  private refreshedAt = -Infinity;

  constructor(parent: Object3D, w: World) {
    this.size = Math.ceil(w.map.size / SQUARE_M);
    this.counts = new Float32Array(this.size * this.size);
    this.pixels = new Uint8Array(this.size * this.size * 4);
    this.texture = new DataTexture(this.pixels, this.size, this.size, RGBAFormat);
    this.texture.magFilter = LinearFilter;
    this.texture.minFilter = LinearFilter;
    const m = this.size * SQUARE_M;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, LIFT_M, 0, m, LIFT_M, 0, m, LIFT_M, m, 0, LIFT_M, 0, m, LIFT_M, m, 0, LIFT_M, m]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2));
    this.material = new MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2 });
    const mesh = new Mesh(g, this.material);
    mesh.renderOrder = 3;
    mesh.frustumCulled = false;
    parent.add(mesh);
  }

  /** `strength` 0–1: full zoomed out, fainter up close where the figures speak for themselves. */
  sync(w: World, now: number, strength: number): void {
    this.material.opacity = strength;
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const n = this.size;
    const c = this.counts;
    c.fill(0);
    for (const z of w.zombies.list) {
      if (z.dead) continue;
      const x = Math.floor(z.x / SQUARE_M);
      const y = Math.floor(z.y / SQUARE_M);
      if (x >= 0 && y >= 0 && x < n && y < n) c[y * n + x]++;
    }
    // A soft spread into the neighbouring squares, so a horde is a stain rather than a checkerboard.
    const p = this.pixels;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= n) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= n) continue;
            sum += c[yy * n + xx] * (dx === 0 && dy === 0 ? 1 : 0.5);
          }
        }
        const o = (y * n + x) * 4;
        p[o] = COLOUR[0];
        p[o + 1] = COLOUR[1];
        p[o + 2] = COLOUR[2];
        p[o + 3] = Math.min(255, Math.round(Math.sqrt(sum) * GLOW_PER_ROOT));
      }
    }
    this.texture.needsUpdate = true;
  }
}
