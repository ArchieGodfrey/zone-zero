import { BufferAttribute, BufferGeometry, CircleGeometry, type Color, DoubleSide, DynamicDrawUsage, InstancedMesh, MeshBasicMaterial, type Object3D } from 'three';

const LIFT_M = 0.6;

/** One kind of flat marker, drawn many times in one go, growing its buffer as needed. */
class Layer {
  mesh: InstancedMesh;
  n = 0;
  private readonly parent: Object3D;
  private readonly geometry: BufferGeometry;
  private readonly material: MeshBasicMaterial;
  private readonly m = new Float32Array(16);

  constructor(parent: Object3D, geometry: BufferGeometry, order: number) {
    this.parent = parent;
    this.geometry = geometry;
    // Markers read over everything, like pins on a map.
    this.material = new MeshBasicMaterial({ depthTest: false, depthWrite: false, transparent: true, side: DoubleSide });
    this.mesh = this.make(512);
    this.mesh.renderOrder = order;
  }

  begin(need: number): void {
    this.n = 0;
    if (need <= this.mesh.instanceMatrix.count) return;
    const order = this.mesh.renderOrder;
    this.parent.remove(this.mesh);
    this.mesh.dispose();
    this.mesh = this.make(need * 2);
    this.mesh.renderOrder = order;
  }

  /** A marker lying flat at x/y, turned to `heading`, `size` metres across. */
  push(x: number, y: number, heading: number, size: number, colour: Color): void {
    const c = Math.cos(-heading) * size;
    const s = Math.sin(-heading) * size;
    this.m.set([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, x, LIFT_M, y, 1]);
    this.mesh.instanceMatrix.array.set(this.m, this.n * 16);
    this.mesh.setColorAt(this.n, colour);
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private make(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    this.parent.add(mesh);
    return mesh;
  }
}

/** A dart pointing along +x: a squad's heading. */
function chevron(): BufferGeometry {
  const g = new BufferGeometry();
  // Flat on the ground (x/z), as two triangles making an arrowhead with a notch.
  g.setAttribute('position', new BufferAttribute(new Float32Array([1, 0, 0, -0.7, 0, -0.7, -0.3, 0, 0, 1, 0, 0, -0.3, 0, 0, -0.7, 0, 0.7]), 3));
  return g;
}

/**
 * Map counters for a zoomed-out view: dots for people (sick ones larger), dots for the dead,
 * darts for squads, all a fixed size on screen.
 */
export class Counters {
  readonly dots: Layer;
  readonly darts: Layer;

  constructor(parent: Object3D) {
    this.dots = new Layer(parent, new CircleGeometry(1, 14).rotateX(-Math.PI / 2), 960);
    this.darts = new Layer(parent, chevron(), 961);
  }

  begin(dots: number, darts: number): void {
    this.dots.begin(dots);
    this.darts.begin(darts);
  }

  end(): void {
    this.dots.end();
    this.darts.end();
  }
}
