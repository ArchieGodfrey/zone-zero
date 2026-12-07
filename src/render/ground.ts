import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RGBAFormat,
  ShadowMaterial,
  type Object3D,
} from 'three';
import { CELL } from '../map/grid.ts';
import type { MapData, RoadKind } from '../map/types.ts';
import type { World } from '../game/core/world.ts';
import { COLOR, WORLD } from './palette.ts';
import { Sketch } from './sketch.ts';

const ROAD_WIDTH: Record<RoadKind, number> = { major: 11, minor: 7, local: 4.5, path: 1.8 };
const PAVEMENT_EXTRA: Record<RoadKind, number> = { major: 4, minor: 3.5, local: 2.5, path: 0 };
const ROAD_ORDER: RoadKind[] = ['path', 'local', 'minor', 'major'];
const OVERLAY_Z = 0.05;
const SHADOW_OPACITY = 0.32;
/** The UI's accent yellow, washed over the district that is picked, on top of its own wash. */
const SELECT_FILL: Rgba = [(COLOR.accent >> 16) & 0xff, (COLOR.accent >> 8) & 0xff, COLOR.accent & 0xff, 110];
const NIGHT_GROUND = new Color(0x6a78a0);
const WHITE = new Color(0xffffff);

export type Rgba = [number, number, number, number];
export interface Edge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  a: number;
  b: number;
}

/**
 * The ground: the map itself (unlit, tinted for the time of day), a shadow catcher, a per-cell
 * overlay that washes each district in a colour, and sketches for marks drawn each frame.
 */
export class Ground {
  readonly marks = new Sketch({ renderOrder: 4 });
  readonly borders = new Sketch({ renderOrder: 3 });
  private readonly map = new Sketch({ opaque: true, renderOrder: -100 });
  private readonly overlay: DataTexture;
  private readonly pixels: Uint8Array;
  /** Every stretch of border between two districts, found once. */
  readonly edges: Edge[];

  constructor(parent: Object3D, w: World) {
    drawMap(this.map, w.map);
    this.map.end();
    const { grid } = w;
    this.pixels = new Uint8Array(grid.w * grid.h * 4);
    this.overlay = new DataTexture(this.pixels, grid.w, grid.h, RGBAFormat);
    this.overlay.magFilter = LinearFilter;
    this.overlay.minFilter = LinearFilter;
    this.overlay.needsUpdate = true;
    const overlayMesh = new Mesh(gridQuad(grid.w * CELL, grid.h * CELL, OVERLAY_Z), new MeshBasicMaterial({ map: this.overlay, transparent: true, depthWrite: false, side: DoubleSide }));
    overlayMesh.renderOrder = 2;
    overlayMesh.frustumCulled = false;
    const shadows = new Mesh(
      new PlaneGeometry(w.map.size, w.map.size).rotateX(-Math.PI / 2).translate(w.map.size / 2, 0.02, w.map.size / 2),
      new ShadowMaterial({ opacity: SHADOW_OPACITY, depthWrite: false }),
    );
    shadows.receiveShadow = true;
    shadows.renderOrder = 1;
    this.edges = districtEdges(w);
    parent.add(this.map.mesh, shadows, overlayMesh, this.borders.mesh, this.marks.mesh);
  }

  /** Night darkens the unlit map the way the lights darken everything standing on it. */
  setLight(dark: number): void {
    (this.map.mesh.material as MeshBasicMaterial).color.copy(WHITE).lerp(NIGHT_GROUND, dark);
  }

  /** Washes every cell in its district's colour (cells in no district stay clear); the selected district also takes a faint fill. */
  paintDistricts(w: World, colourOf: (district: number) => Rgba, selected: number | null): void {
    const colours = w.city.districts.map((d) => colourOf(d.id));
    if (selected !== null) colours[selected] = over(colours[selected], SELECT_FILL);
    const of = w.city.districtOf;
    const px = this.pixels;
    for (let i = 0; i < of.length; i++) {
      const k = of[i];
      if (k < 0) px.fill(0, i * 4, i * 4 + 4);
      else px.set(colours[k], i * 4);
    }
    this.overlay.needsUpdate = true;
  }
}

/** Lays `fill` over `base`, blended the way the two layers blend once drawn on the map. */
function over(base: Rgba, fill: Rgba): Rgba {
  const fa = fill[3] / 255;
  const ba = base[3] / 255;
  const a = fa + ba * (1 - fa);
  if (a <= 0) return base;
  const k = (ba * (1 - fa)) / a;
  return [
    Math.round(fill[0] * fa + base[0] * k),
    Math.round(fill[1] * fa + base[1] * k),
    Math.round(fill[2] * fa + base[2] * k),
    Math.round(a * 255),
  ];
}

function gridQuad(width: number, depth: number, y: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([0, y, 0, width, y, 0, width, y, depth, 0, y, 0, width, y, depth, 0, y, depth]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), 2));
  return g;
}

/** Cell edges where one district meets another, as ground-space segments. */
function districtEdges(w: World): Edge[] {
  const { grid } = w;
  const of = w.city.districtOf;
  const out: Edge[] = [];
  for (let i = 0; i < of.length; i++) {
    const a = of[i];
    if (a < 0) continue;
    const x = (i % grid.w) * CELL;
    const y = Math.floor(i / grid.w) * CELL;
    const right = i % grid.w < grid.w - 1 ? of[i + 1] : -1;
    const below = i + grid.w < of.length ? of[i + grid.w] : -1;
    if (right >= 0 && right !== a) out.push({ x0: x + CELL, y0: y, x1: x + CELL, y1: y + CELL, a, b: right });
    if (below >= 0 && below !== a) out.push({ x0: x, y0: y + CELL, x1: x + CELL, y1: y + CELL, a, b: below });
  }
  return out;
}

function drawMap(s: Sketch, map: MapData): void {
  s.begin();
  s.rect(0, 0, map.size, map.size, 0, WORLD.ground);
  for (const p of map.parks) s.poly(p, 0, WORLD.park);
  for (const p of map.parks) if (p.length >= 3) s.line(p, 0, 1.2, WORLD.parkEdge, 1, true, false);

  for (const r of map.rivers) s.line(r.pts, 0, r.width + 4, WORLD.shore);
  for (const p of map.water) if (p.length >= 3) s.line(p, 0, 4, WORLD.shore, 1, true);
  for (const p of map.water) s.poly(p, 0, WORLD.water);
  for (const r of map.rivers) s.line(r.pts, 0, r.width, WORLD.water);

  // Pavements first, all together, so asphalt laid over them joins cleanly at junctions.
  for (const kind of ROAD_ORDER) {
    if (PAVEMENT_EXTRA[kind] === 0) continue;
    for (const pts of roadsOf(map, kind)) s.line(pts, 0, ROAD_WIDTH[kind] + PAVEMENT_EXTRA[kind], WORLD.pavement);
  }
  for (const pts of roadsOf(map, 'path')) s.line(pts, 0, ROAD_WIDTH.path, WORLD.path);
  for (const kind of ROAD_ORDER) {
    if (kind === 'path') continue;
    for (const pts of roadsOf(map, kind)) s.line(pts, 0, ROAD_WIDTH[kind], kind === 'major' ? WORLD.majorRoad : WORLD.road);
  }
  for (const pts of roadsOf(map, 'major')) s.line(pts, 0, 0.35, WORLD.roadMarking, 1, false, false);
}

const roadsOf = (map: MapData, kind: RoadKind) => map.roads.filter((r) => r.kind === kind).map((r) => r.pts);
