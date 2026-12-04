import { BoxGeometry, Color, InstancedMesh, Matrix4, MeshLambertMaterial, type Object3D } from 'three';
import type { Pt } from '../map/types.ts';
import type { World } from '../sim/world.ts';
import { POI_COLOR, shade } from './palette.ts';
import { openRing } from './sketch.ts';

const REFRESH_MS = 300;
const DOOR = { width: 2.4, height: 3.2, depth: 0.45 };
const MAT = { width: 3.2, depth: 1.9, height: 0.08, out: 1.3 };
const HOME_DOOR = 0x5a3a24;
const HOME_MAT = 0xb9a27c;
const BROKEN = 0xd04a3a;
const CLOSED = 0x6b7079;
const ATTACK_FLASH_S = 1.5;

interface Door {
  kind: 'home' | 'shelter';
  id: number;
  cell: number;
}

/**
 * Every building's entrances: a door on the wall and a mat on the pavement outside, so it's clear
 * where people go in and out and where zombies gather to break in.
 */
export class Doors {
  private readonly doors: Door[] = [];
  private readonly slabs: InstancedMesh;
  private readonly mats: InstancedMesh;
  private refreshedAt = -Infinity;

  constructor(parent: Object3D, w: World) {
    const placements: Matrix4[][] = [];
    const add = (kind: 'home' | 'shelter', id: number, pts: Pt[], cells: number[]) => {
      const ring = openRing(pts);
      for (const cell of cells) {
        const at = wallPoint(ring, w.grid.centreX(cell), w.grid.centreY(cell));
        if (!at) continue;
        this.doors.push({ kind, id, cell });
        const turn = new Matrix4().makeRotationY(-Math.atan2(at.ey, at.ex));
        placements.push([
          new Matrix4().makeTranslation(at.x + at.nx * 0.05, DOOR.height / 2, at.y + at.ny * 0.05).multiply(turn),
          new Matrix4().makeTranslation(at.x + at.nx * MAT.out, MAT.height / 2, at.y + at.ny * MAT.out).multiply(turn),
        ]);
      }
    };
    for (const h of w.homes) add('home', h.id, h.pts, h.doors);
    for (const s of w.shelters) add('shelter', s.id, s.pts, s.doors);

    const n = Math.max(1, this.doors.length);
    this.slabs = new InstancedMesh(new BoxGeometry(DOOR.width, DOOR.height, DOOR.depth), new MeshLambertMaterial(), n);
    this.mats = new InstancedMesh(new BoxGeometry(MAT.width, MAT.height, MAT.depth), new MeshLambertMaterial(), n);
    const white = new Color(0xffffff);
    placements.forEach(([slab, mat], i) => {
      this.slabs.setMatrixAt(i, slab);
      this.mats.setMatrixAt(i, mat);
      this.slabs.setColorAt(i, white);
      this.mats.setColorAt(i, white);
    });
    for (const mesh of [this.slabs, this.mats]) {
      mesh.count = this.doors.length;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }

  sync(w: World, now: number): void {
    if (now - this.refreshedAt < REFRESH_MS) return;
    this.refreshedAt = now;
    const c = new Color();
    this.doors.forEach((d, i) => {
      const [door, mat] = this.colours(w, d);
      const light = !w.explored[d.cell] ? 0.12 : !w.visible[d.cell] ? 0.5 : 1;
      this.slabs.setColorAt(i, c.setHex(shade(door, light)));
      this.mats.setColorAt(i, c.setHex(shade(mat, light)));
    });
    for (const mesh of [this.slabs, this.mats]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private colours(w: World, d: Door): [number, number] {
    const watched = w.visible[d.cell] === 1;
    if (d.kind === 'home') {
      const h = w.homes[d.id];
      if (watched && (h.breached || w.t - h.lastAttackedAt < ATTACK_FLASH_S)) return [BROKEN, BROKEN];
      return [HOME_DOOR, HOME_MAT];
    }
    const s = w.shelters[d.id];
    if (!s.active || s.overrun || !s.accepting) return [CLOSED, shade(CLOSED, 1.3)];
    if (watched && w.t - s.lastAttackedAt < ATTACK_FLASH_S) return [BROKEN, BROKEN];
    return [shade(POI_COLOR[s.kind], 0.85), POI_COLOR[s.kind]];
  }
}

/** The nearest point on a building's walls to a door cell, the wall's direction and its outward normal. */
function wallPoint(ring: Pt[], px: number, py: number): { x: number; y: number; ex: number; ey: number; nx: number; ny: number } | null {
  let best: { x: number; y: number; ex: number; ey: number; d: number } | null = null;
  for (let i = 0; i < ring.length; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[(i + 1) % ring.length];
    const ex = bx - ax;
    const ey = by - ay;
    const len2 = ex * ex + ey * ey;
    if (len2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / len2));
    const x = ax + ex * t;
    const y = ay + ey * t;
    const d = Math.hypot(px - x, py - y);
    if (!best || d < best.d) best = { x, y, ex, ey, d };
  }
  if (!best || best.d < 1e-6) return null;
  return { x: best.x, y: best.y, ex: best.ex, ey: best.ey, nx: (px - best.x) / best.d, ny: (py - best.y) / best.d };
}
