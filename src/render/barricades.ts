import { BoxGeometry, InstancedMesh, MeshLambertMaterial, Object3D } from 'three';
import { CELL } from '../map/grid.ts';
import type { World } from '../game/core/world.ts';
import { COLOR } from './palette.ts';

/** A barricade plank is this wide along the perimeter and stands this tall: high enough to see from away. */
const PLANK_W = CELL * 1.05;
const PLANK_H = 4.5;
const PLANK_T = 0.9;
const NDX = [1, -1, 0, 0];
const NDY = [0, 0, 1, -1];

/**
 * Barricades around a fortified district: a standing plank across each barricaded cell, lying
 * perpendicular to the way out of the district. Rebuilt only when a fortify has added any.
 */
export class Barricades {
  private readonly mesh: InstancedMesh;
  private readonly dummy = new Object3D();
  private built = -1;

  constructor(parent: Object3D, w: World) {
    // Capacity: every cell that could ever be barricaded — an open cell with an open neighbour outside its district.
    const { grid } = w;
    const of = w.city.districtOf;
    let capacity = 0;
    for (let i = 0; i < of.length; i++) {
      if (of[i] < 0 || grid.blocked[i] !== 0) continue;
      const x = i % grid.w;
      const y = Math.floor(i / grid.w);
      for (let k = 0; k < 4; k++) {
        const nx = x + NDX[k];
        const ny = y + NDY[k];
        if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
        const j = ny * grid.w + nx;
        if (of[j] !== of[i] && grid.blocked[j] === 0) {
          capacity++;
          break;
        }
      }
    }
    const geo = new BoxGeometry(PLANK_W, PLANK_H, PLANK_T).translate(0, PLANK_H / 2, 0);
    this.mesh = new InstancedMesh(geo, new MeshLambertMaterial({ color: COLOR.barricade }), Math.max(1, capacity));
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    parent.add(this.mesh);
  }

  /** Stands the planks up whenever a fortify has added barricades. */
  sync(w: World): void {
    if (w.measures.barricades === this.built) return;
    this.built = w.measures.barricades;
    const { grid } = w;
    const of = w.city.districtOf;
    const bar = grid.barricade;
    let n = 0;
    for (let i = 0; i < of.length && n < this.mesh.instanceMatrix.count; i++) {
      if (bar[i] === 0 || of[i] < 0) continue;
      // Outward, towards whatever is not in this district; the plank lies across that.
      let ox = 0;
      let oy = 0;
      const x = i % grid.w;
      const y = Math.floor(i / grid.w);
      for (let k = 0; k < 4; k++) {
        const nx = x + NDX[k];
        const ny = y + NDY[k];
        if (nx < 0 || ny < 0 || nx >= grid.w || ny >= grid.h) continue;
        const j = ny * grid.w + nx;
        if (of[j] !== of[i] && grid.blocked[j] === 0) {
          ox += NDX[k];
          oy += NDY[k];
        }
      }
      const len = Math.hypot(ox, oy);
      if (len === 0) continue;
      this.dummy.position.set(grid.centreX(i), 0, grid.centreY(i));
      this.dummy.rotation.set(0, Math.atan2(-ox, -oy), 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n++, this.dummy.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }
}