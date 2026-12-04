import {
  Box3,
  BoxGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  MeshLambertMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import type { StructureKind, VehicleKind } from '../sim/config.ts';
import { figureGeometry } from './agents.ts';
import { COLOR } from './palette.ts';
import { buildStructure, buildVehicle } from './units.ts';

export type PreviewKind = 'barricade' | 'checkpoint' | 'squad' | 'crew' | StructureKind | VehicleKind;

const SPIN_RAD_PER_S = 0.9;
const PIXEL_RATIO = 2;

function figures(colour: number, count: number): Group {
  const g = new Group();
  const geometry = figureGeometry();
  const material = new MeshLambertMaterial({ color: colour });
  for (let k = 0; k < count; k++) {
    const m = new Mesh(geometry, material);
    const a = (k / count) * Math.PI * 2 + Math.PI / 4;
    m.position.set(count > 1 ? Math.cos(a) * 1.1 : 0, 0, count > 1 ? Math.sin(a) * 1.1 : 0);
    g.add(m);
  }
  return g;
}

function model(kind: PreviewKind): Object3D {
  switch (kind) {
    case 'barricade': {
      const g = new Group();
      const box = new BoxGeometry(3, 1.4, 3);
      const material = new MeshLambertMaterial({ color: COLOR.barricadeTop });
      for (let k = -1; k <= 1; k++) g.add(new Mesh(box, material).translateX(k * 3.05).translateY(0.7));
      return g;
    }
    case 'checkpoint': {
      const g = new Group();
      g.add(new Mesh(new BoxGeometry(7, 0.1, 7), new MeshLambertMaterial({ color: COLOR.checkpoint })));
      g.add(new Mesh(new BoxGeometry(2.4, 2.4, 2.4), new MeshLambertMaterial({ color: 0xf2f2f2 })).translateY(1.2));
      g.add(new Mesh(new BoxGeometry(4, 0.2, 0.2), new MeshLambertMaterial({ color: 0xd04a3a })).translateY(1).translateX(3));
      return g;
    }
    case 'squad':
      return figures(COLOR.squad, 4);
    case 'crew': {
      const g = figures(COLOR.crew, 1);
      g.add(new Mesh(new BoxGeometry(0.9, 0.7, 0.9), new MeshLambertMaterial({ color: 0x9a7a4a })).translateX(1).translateY(0.35));
      return g;
    }
    case 'car':
    case 'van':
    case 'bus':
    case 'apc':
    case 'heli':
    case 'decoy':
    case 'lorry':
      return buildVehicle(kind);
    default:
      return buildStructure(kind);
  }
}

/**
 * Small turntable renders of the things you can build or recruit, drawn into each card's canvas
 * from one shared offscreen renderer.
 */
export class Previews {
  private readonly gl = new WebGLRenderer({ antialias: true, alpha: true });
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private readonly models = new Map<PreviewKind, { root: Group; size: number; centreY: number }>();

  constructor(width: number, height: number) {
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    this.gl.setPixelRatio(PIXEL_RATIO);
    this.gl.setSize(width, height);
    this.gl.setClearColor(0x000000, 0);
    const sun = new DirectionalLight(0xfff1dc, 2.6);
    sun.position.set(-4, 8, 5);
    this.scene.add(sun, new HemisphereLight(0xdfe8ff, 0x3a3428, 1.3));
  }

  draw(kind: PreviewKind, canvas: HTMLCanvasElement, seconds: number): void {
    const entry = this.entry(kind);
    for (const m of this.models.values()) m.root.visible = m === entry;
    entry.root.rotation.y = seconds * SPIN_RAD_PER_S;
    const aspect = canvas.width / canvas.height;
    const half = entry.size * 0.62;
    this.camera.left = -half * aspect;
    this.camera.right = half * aspect;
    this.camera.top = half;
    this.camera.bottom = -half;
    this.camera.position.set(40, entry.centreY + 24, 40);
    this.camera.lookAt(0, entry.centreY, 0);
    this.camera.updateProjectionMatrix();
    this.gl.render(this.scene, this.camera);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(this.gl.domElement, 0, 0, canvas.width, canvas.height);
  }

  private entry(kind: PreviewKind): { root: Group; size: number; centreY: number } {
    let entry = this.models.get(kind);
    if (entry) return entry;
    const root = new Group();
    const inner = model(kind);
    root.add(inner);
    const box = new Box3().setFromObject(inner);
    const centre = box.getCenter(new Vector3());
    inner.position.x -= centre.x;
    inner.position.z -= centre.z;
    const size = box.getSize(new Vector3());
    entry = { root, size: Math.max(size.x, size.y * 1.3, size.z, 2), centreY: centre.y };
    this.scene.add(root);
    this.models.set(kind, entry);
    return entry;
  }
}
