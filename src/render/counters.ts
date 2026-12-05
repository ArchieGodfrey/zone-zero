import { BufferAttribute, BufferGeometry, CircleGeometry, type Color, DoubleSide, DynamicDrawUsage, InstancedMesh, MeshBasicMaterial, type Object3D, PlaneGeometry } from 'three';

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
    this.pushRect(x, y, heading, size, size, colour);
  }

  /** A marker stretched to `length` metres along its heading and `width` across it. */
  pushRect(x: number, y: number, heading: number, length: number, width: number, colour: Color): void {
    const c = Math.cos(-heading);
    const s = Math.sin(-heading);
    this.m.set([c * length, 0, -s * length, 0, 0, 1, 0, 0, s * width, 0, c * width, 0, x, LIFT_M, y, 1]);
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
 * darts for squads, blocks for vehicles (squares for cars, bars for buses and trains), all a fixed
 * size on screen.
 */
export class Counters {
  readonly dots: Layer;
  readonly darts: Layer;
  readonly blocks: Layer;

  constructor(parent: Object3D) {
    this.blocks = new Layer(parent, new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 959);
    this.dots = new Layer(parent, new CircleGeometry(1, 14).rotateX(-Math.PI / 2), 960);
    this.darts = new Layer(parent, chevron(), 961);
  }

  begin(dots: number, darts: number, blocks = 0): void {
    this.dots.begin(dots);
    this.darts.begin(darts);
    this.blocks.begin(blocks);
  }

  end(): void {
    this.dots.end();
    this.darts.end();
    this.blocks.end();
  }
}
