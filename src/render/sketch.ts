import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  ShapeUtils,
  Vector2,
  type Material,
} from 'three';
import type { Pt } from '../map/types.ts';

const INITIAL_VERTICES = 4096;
const JOINT_SEGMENTS = 6;
const STRAIGHT_COS = 0.996;

export interface SketchOptions {
  /** Draw over everything, ignoring depth (labels and effects that must never hide behind buildings). */
  onTop?: boolean;
  /** Opaque layers are cheaper and sort with depth; translucent ones blend. */
  opaque?: boolean;
  renderOrder?: number;
  material?: Material;
}

/**
 * A growable triangle soup with per-vertex colour and alpha, for things drawn as flat shapes:
 * roads, rings, paths, outlines. Coordinates are ground metres (x east, y south, z up).
 * Call begin(), draw, then end() each time it changes.
 */
export class Sketch {
  readonly mesh: Mesh;
  private positions = new Float32Array(INITIAL_VERTICES * 3);
  private colours = new Float32Array(INITIAL_VERTICES * 4);
  private count = 0;
  private readonly geometry = new BufferGeometry();

  constructor(options: SketchOptions = {}) {
    const material =
      options.material ??
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: !options.opaque,
        depthWrite: false,
        depthTest: !options.onTop,
        side: DoubleSide,
      });
    this.attach();
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = options.renderOrder ?? 0;
  }

  begin(): this {
    this.count = 0;
    return this;
  }

  end(): void {
    const pos = this.geometry.getAttribute('position') as BufferAttribute;
    const col = this.geometry.getAttribute('color') as BufferAttribute;
    if (pos.array !== this.positions) this.attach();
    else {
      pos.clearUpdateRanges();
      pos.addUpdateRange(0, this.count * 3);
      pos.needsUpdate = true;
      col.clearUpdateRanges();
      col.addUpdateRange(0, this.count * 4);
      col.needsUpdate = true;
    }
    this.geometry.setDrawRange(0, this.count);
    this.mesh.visible = this.count > 0;
  }

  /** A strip of the given width along a polyline, with rounded joints. */
  line(pts: readonly Pt[], z: number, width: number, colour: number, alpha = 1, closed = false, roundJoints = true): this {
    const n = pts.length;
    if (n < 2) return this;
    const half = width / 2;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % n];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 1e-6) continue;
      const nx = (-dy / len) * half;
      const ny = (dx / len) * half;
      this.quad(x0 + nx, y0 + ny, z, x1 + nx, y1 + ny, z, x1 - nx, y1 - ny, z, x0 - nx, y0 - ny, z, colour, alpha);
    }
    if (roundJoints && half > 0) {
      const from = closed ? 0 : 1;
      const to = closed ? n : n - 1;
      for (let i = from; i < to; i++) {
        const [px, py] = pts[(i - 1 + n) % n];
        const [x, y] = pts[i];
        const [nx, ny] = pts[(i + 1) % n];
        if (nearlyStraight(x - px, y - py, nx - x, ny - y)) continue;
        this.disc(x, y, half, z, colour, alpha, JOINT_SEGMENTS);
      }
    }
    return this;
  }

  segment(x0: number, y0: number, x1: number, y1: number, z: number, width: number, colour: number, alpha = 1): this {
    return this.line(
      [
        [x0, y0],
        [x1, y1],
      ],
      z,
      width,
      colour,
      alpha,
      false,
      false,
    );
  }

  /**
   * A dashed parabolic arc through the air from one ground point to another, ending in an
   * arrowhead. `phase` (0–1) slides the dashes towards the destination.
   */
  arc(x0: number, y0: number, x1: number, y1: number, height: number, width: number, head: number, colour: number, alpha: number, segments: number, phase: number): this {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 1) return this;
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy * (width / 2);
    const ny = ux * (width / 2);
    const z = (t: number) => 0.4 + 4 * height * t * (1 - t);
    // Stop short of the end so the arrowhead sits on the tip.
    const end = Math.max(0, 1 - head / len);
    for (let k = 0; k < segments; k++) {
      if ((k - Math.floor(phase * 3) + 3) % 3 === 0) continue;
      const t0 = (k / segments) * end;
      const t1 = ((k + 1) / segments) * end;
      const ax = x0 + dx * t0;
      const ay = y0 + dy * t0;
      const bx = x0 + dx * t1;
      const by = y0 + dy * t1;
      this.quad(ax + nx, ay + ny, z(t0), bx + nx, by + ny, z(t1), bx - nx, by - ny, z(t1), ax - nx, ay - ny, z(t0), colour, alpha);
    }
    const tipZ = z(1);
    const bx = x1 - ux * head;
    const by = y1 - uy * head;
    this.vertex(x1, y1, tipZ, colour, alpha);
    this.vertex(bx + -uy * head * 0.6, by + ux * head * 0.6, z(end), colour, alpha);
    this.vertex(bx - -uy * head * 0.6, by - ux * head * 0.6, z(end), colour, alpha);
    return this.ring(x1, y1, head * 0.8, 0.3, width * 0.8, colour, alpha * 0.8, 20);
  }

  /** A filled pie slice with an outlined rim, e.g. a field of view. */
  fan(x: number, y: number, angle: number, r: number, halfAngle: number, z: number, colour: number, alpha: number, edgeWidth: number, edgeAlpha: number, segments = 24): this {
    const rim: Pt[] = [[x, y]];
    for (let i = 0; i <= segments; i++) {
      const a = angle - halfAngle + (2 * halfAngle * i) / segments;
      rim.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    for (let i = 1; i < rim.length - 1; i++) this.triangle(x, y, rim[i][0], rim[i][1], rim[i + 1][0], rim[i + 1][1], z, colour, alpha);
    return this.line(rim, z + 0.01, edgeWidth, colour, edgeAlpha, true, false);
  }

  ring(x: number, y: number, r: number, z: number, width: number, colour: number, alpha = 1, segments = 48): this {
    const inner = Math.max(0, r - width / 2);
    const outer = r + width / 2;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0);
      const s0 = Math.sin(a0);
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      this.quad(x + c0 * outer, y + s0 * outer, z, x + c1 * outer, y + s1 * outer, z, x + c1 * inner, y + s1 * inner, z, x + c0 * inner, y + s0 * inner, z, colour, alpha);
    }
    return this;
  }

  disc(x: number, y: number, r: number, z: number, colour: number, alpha = 1, segments = 32): this {
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      this.vertex(x, y, z, colour, alpha);
      this.vertex(x + Math.cos(a0) * r, y + Math.sin(a0) * r, z, colour, alpha);
      this.vertex(x + Math.cos(a1) * r, y + Math.sin(a1) * r, z, colour, alpha);
    }
    return this;
  }

  /** A filled simple polygon (no holes). */
  poly(pts: readonly Pt[], z: number, colour: number, alpha = 1): this {
    const ring = openRing(pts);
    if (ring.length < 3) return this;
    const contour = ring.map(([x, y]) => new Vector2(x, y));
    for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
      for (const k of [a, b, c]) this.vertex(ring[k][0], ring[k][1], z, colour, alpha);
    }
    return this;
  }

  rect(x0: number, y0: number, x1: number, y1: number, z: number, colour: number, alpha = 1): this {
    return this.quad(x0, y0, z, x1, y0, z, x1, y1, z, x0, y1, z, colour, alpha);
  }

  /** Any four corners in 3D, as two triangles. */
  quad(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    dx: number,
    dy: number,
    dz: number,
    colour: number,
    alpha = 1,
  ): this {
    this.vertex(ax, ay, az, colour, alpha);
    this.vertex(bx, by, bz, colour, alpha);
    this.vertex(cx, cy, cz, colour, alpha);
    this.vertex(ax, ay, az, colour, alpha);
    this.vertex(cx, cy, cz, colour, alpha);
    this.vertex(dx, dy, dz, colour, alpha);
    return this;
  }

  triangle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, z: number, colour: number, alpha = 1): this {
    this.vertex(ax, ay, z, colour, alpha);
    this.vertex(bx, by, z, colour, alpha);
    this.vertex(cx, cy, z, colour, alpha);
    return this;
  }

  private vertex(x: number, y: number, z: number, colour: number, alpha: number): void {
    if (this.count * 3 + 3 > this.positions.length) this.grow();
    const p = this.count * 3;
    this.positions[p] = x;
    this.positions[p + 1] = z;
    this.positions[p + 2] = y;
    const c = this.count * 4;
    this.colours[c] = ((colour >> 16) & 0xff) / 255;
    this.colours[c + 1] = ((colour >> 8) & 0xff) / 255;
    this.colours[c + 2] = (colour & 0xff) / 255;
    this.colours[c + 3] = alpha;
    this.count++;
  }

  private grow(): void {
    const positions = new Float32Array(this.positions.length * 2);
    positions.set(this.positions);
    const colours = new Float32Array(this.colours.length * 2);
    colours.set(this.colours);
    this.positions = positions;
    this.colours = colours;
  }

  private attach(): void {
    const pos = new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage);
    const col = new BufferAttribute(this.colours, 4).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('position', pos);
    this.geometry.setAttribute('color', col);
  }
}

/** A joint this straight leaves no visible gap between the two segment strips. */
function nearlyStraight(ax: number, ay: number, bx: number, by: number): boolean {
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  return la > 0 && lb > 0 && (ax * bx + ay * by) / (la * lb) > STRAIGHT_COS;
}

export function openRing(pts: readonly Pt[]): Pt[] {
  const closed = pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
  return closed ? pts.slice(0, -1) : [...pts];
}
