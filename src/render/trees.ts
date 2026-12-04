import { Color, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, type Object3D } from 'three';
import { boundsOf, pointInPolygon } from '../map/geom.ts';
import type { MapData } from '../map/types.ts';
import type { World } from '../sim/world.ts';
import { shade, WORLD } from './palette.ts';

const SPACING_M = 9;
const MAX_TREES = 3500;
const HEIGHT_M = [6, 10] as const;
const REFRESH_MS = 500;

interface Tree {
  x: number;
  y: number;
  cell: number;
  size: number;
  colour: number;
}

/** Trees scattered through parks: a trunk and a faceted canopy each, dimmed with the fog. */
export class Trees {
  private readonly trees: Tree[] = [];
  private readonly canopies: InstancedMesh;
  private readonly trunks: InstancedMesh;
  private refreshedAt = -Infinity;

  constructor(parent: Object3D, w: World) {
    for (const p of plant(w.map)) this.trees.push({ ...p, cell: w.grid.cellAt(p.x, p.y) });
    const n = Math.max(1, this.trees.length);
    this.canopies = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshLambertMaterial({ flatShading: true }), n);
    this.trunks = new InstancedMesh(new CylinderGeometry(0.18, 0.26, 1, 6).translate(0, 0.5, 0), new MeshLambertMaterial({ color: WORLD.treeTrunk }), n);
    const m = new Matrix4();
    const white = new Color(0xffffff);
    this.trees.forEach((t, i) => {
      const r = t.size * 0.32;
      m.makeScale(r, r * 1.15, r).setPosition(t.x, t.size - r * 1.05, t.y);
      this.canopies.setMatrixAt(i, m);
      this.canopies.setColorAt(i, white);
      m.makeScale(t.size / 6, t.size * 0.55, t.size / 6).setPosition(t.x, 0, t.y);
      this.trunks.setMatrixAt(i, m);
    });
    this.canopies.count = this.trunks.count = this.trees.length;
    for (const mesh of [this.canopies, this.trunks]) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }

  sync(w: World, now: number): void {
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const c = new Color();
    this.trees.forEach((t, i) => {
      const seen = t.cell >= 0 && w.explored[t.cell] === 1;
      const watched = t.cell >= 0 && w.visible[t.cell] === 1;
      const light = !seen ? 0.12 : !watched ? 0.5 : 1;
      this.canopies.setColorAt(i, c.setHex(shade(t.colour, light)));
    });
    if (this.canopies.instanceColor) this.canopies.instanceColor.needsUpdate = true;
  }
}

function plant(map: MapData): { x: number; y: number; size: number; colour: number }[] {
  const out: { x: number; y: number; size: number; colour: number }[] = [];
  let n = 0;
  for (const park of map.parks) {
    if (park.length < 3) continue;
    const b = boundsOf(park);
    for (let y = b.minY + SPACING_M / 2; y < b.maxY; y += SPACING_M) {
      for (let x = b.minX + SPACING_M / 2; x < b.maxX; x += SPACING_M) {
        const r = noise(++n);
        // Leave clearings: roughly a third of spots stay open lawn.
        if (r < 0.35) continue;
        const px = x + (noise(n * 3) - 0.5) * SPACING_M * 0.8;
        const py = y + (noise(n * 7) - 0.5) * SPACING_M * 0.8;
        if (px < 0 || py < 0 || px > map.size || py > map.size || !pointInPolygon(px, py, park)) continue;
        out.push({
          x: px,
          y: py,
          size: HEIGHT_M[0] + (HEIGHT_M[1] - HEIGHT_M[0]) * noise(n * 11),
          colour: WORLD.treeCanopy[Math.floor(noise(n * 13) * WORLD.treeCanopy.length)],
        });
        if (out.length >= MAX_TREES) return out;
      }
    }
  }
  return out;
}

/** Deterministic 0–1 noise, so the same map always grows the same trees. */
function noise(n: number): number {
  let h = Math.imul(n ^ 0x27d4eb2d, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca77);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
