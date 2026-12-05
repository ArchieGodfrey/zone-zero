import { BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, MeshLambertMaterial, type Object3D } from 'three';
import { CELL } from '../map/grid.ts';
import type { World } from '../game/core/world.ts';
import { BARRICADE } from '../game/features/abilities/config.ts';

const HEIGHT_M = 1.4;
const MAX = 4096;
const WHOLE = new Color(0xb08850);
const BATTERED = new Color(0xd04a3a);

/** Barricades as low blocks of rubble on their cells, redder the more they have been battered. */
export class Barricades {
  private readonly mesh: InstancedMesh;
  private version = -1;

  constructor(parent: Object3D) {
    this.mesh = new InstancedMesh(new BoxGeometry(CELL, HEIGHT_M, CELL).translate(0, HEIGHT_M / 2, 0), new MeshLambertMaterial(), MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }

  sync(w: World, now: number): void {
    // Battering changes nothing structural, so redraw on new barricades and a few times a second.
    const key = w.abilities.barricadeVersion * 1000 + Math.floor(now / 250);
    if (key === this.version) return;
    this.version = key;
    const m = new Matrix4();
    const c = new Color();
    let n = 0;
    const b = w.grid.barricade;
    for (let i = 0; i < b.length && n < MAX; i++) {
      if (b[i] === 0) continue;
      m.makeTranslation(w.grid.centreX(i), 0, w.grid.centreY(i));
      this.mesh.setMatrixAt(n, m);
      this.mesh.setColorAt(n, c.copy(BATTERED).lerp(WHOLE, b[i] / BARRICADE.hp));
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
