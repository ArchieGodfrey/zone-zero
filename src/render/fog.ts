import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, LinearFilter, Mesh, MeshBasicMaterial, RGBAFormat, type Object3D } from 'three';
import { CELL } from '../map/grid.ts';
import type { World } from '../sim/world.ts';

/** High enough to sit over every rooftop, so nothing in an unexplored district shows through. */
const CLOUD_Y = 32;
const CLOUD_RGB = [16, 14, 12] as const;
const CLOUD_ALPHA = 238;
/** Cells of softening at a cloud's edge, so it reads as a mass rather than a stencil. */
const SOFTEN = 3;

/**
 * The fog over districts nobody has explored: one dark layer above the city, solid over unknown
 * districts and clear over known ones, redrawn whenever a district's fog lifts.
 */
export class FogClouds {
  private readonly pixels: Uint8Array;
  private readonly texture: DataTexture;
  private readonly mesh: Mesh;
  private known = -1;

  constructor(parent: Object3D, w: World) {
    const { grid } = w;
    this.pixels = new Uint8Array(grid.w * grid.h * 4);
    this.texture = new DataTexture(this.pixels, grid.w, grid.h, RGBAFormat);
    this.texture.magFilter = LinearFilter;
    this.texture.minFilter = LinearFilter;
    const width = grid.w * CELL;
    const depth = grid.h * CELL;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, CLOUD_Y, 0, width, CLOUD_Y, 0, width, CLOUD_Y, depth, 0, CLOUD_Y, 0, width, CLOUD_Y, depth, 0, CLOUD_Y, depth]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2));
    this.mesh = new Mesh(g, new MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, side: DoubleSide }));
    this.mesh.renderOrder = 20;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  sync(w: World): void {
    const known = w.wards.filter((k) => k.known).length;
    if (known === this.known || w.knownCells.length === 0) return;
    this.known = known;
    const { grid } = w;
    // A box blur of the unknown mask gives the clouds soft edges.
    const raw = new Float32Array(grid.w * grid.h);
    for (let i = 0; i < raw.length; i++) raw[i] = w.knownCells[i] ? 0 : 1;
    for (let gy = 0; gy < grid.h; gy++) {
      for (let gx = 0; gx < grid.w; gx++) {
        let sum = 0;
        let n = 0;
        for (let dy = -SOFTEN; dy <= SOFTEN; dy++) {
          const y = gy + dy;
          if (y < 0 || y >= grid.h) continue;
          for (let dx = -SOFTEN; dx <= SOFTEN; dx++) {
            const x = gx + dx;
            if (x < 0 || x >= grid.w) continue;
            sum += raw[y * grid.w + x];
            n++;
          }
        }
        const o = (gy * grid.w + gx) * 4;
        this.pixels[o] = CLOUD_RGB[0];
        this.pixels[o + 1] = CLOUD_RGB[1];
        this.pixels[o + 2] = CLOUD_RGB[2];
        this.pixels[o + 3] = Math.round((sum / n) * CLOUD_ALPHA);
      }
    }
    this.texture.needsUpdate = true;
  }
}
