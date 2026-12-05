import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  TorusGeometry,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { Pt } from '../map/types.ts';
import type { StructureKind, VehicleKind } from '../sim/config.ts';
import type { Structure, Vehicle, World } from '../sim/world.ts';
import { COLOR, STRUCTURE_COLOR } from './palette.ts';
import type { Sketch } from './sketch.ts';

const VEHICLE_TURN_RATE = 0.2;
const SIREN_PULSE_MS = 900;
const SIREN_REACH_M = 45;

const lambert = (color: number, emissive = 0x000000) => new MeshLambertMaterial({ color, emissive });
const WOOD = lambert(0x6b4a2f);
const SANDBAG = lambert(0xb59c6d);
const METAL = lambert(0x3c4046);
const GLASS = lambert(0x1b2a3a);
const CRATE = lambert(0x9a7a4a);

function part(geometry: BufferGeometry, material: Material, x: number, y: number, z: number): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  return mesh;
}

export function buildStructure(kind: StructureKind): Group {
  const g = new Group();
  const accent = lambert(STRUCTURE_COLOR[kind], STRUCTURE_COLOR[kind]);
  (accent as MeshLambertMaterial).emissiveIntensity = 0.25;
  switch (kind) {
    case 'watchtower': {
      const leg = new BoxGeometry(0.3, 8, 0.3);
      for (const [x, z] of [
        [-1.2, -1.2],
        [1.2, -1.2],
        [1.2, 1.2],
        [-1.2, 1.2],
      ]) {
        g.add(part(leg, WOOD, x, 4, z));
      }
      g.add(part(new BoxGeometry(3.2, 0.3, 3.2), WOOD, 0, 8, 0));
      g.add(part(new BoxGeometry(3.2, 1, 0.15), WOOD, 0, 8.6, 1.55), part(new BoxGeometry(3.2, 1, 0.15), WOOD, 0, 8.6, -1.55));
      g.add(part(new ConeGeometry(2.6, 1.6, 4).rotateY(Math.PI / 4), accent, 0, 10, 0));
      break;
    }
    case 'gunNest':
      g.add(part(new TorusGeometry(1.6, 0.55, 6, 14).rotateX(Math.PI / 2), SANDBAG, 0, 0.5, 0));
      g.add(part(new BoxGeometry(2.2, 0.25, 0.25), METAL, 0.9, 1.1, 0));
      g.add(part(new BoxGeometry(0.6, 0.6, 0.6), accent, 0, 0.9, 0));
      break;
    case 'siren':
      g.add(part(new CylinderGeometry(0.12, 0.16, 6, 6), METAL, 0, 3, 0));
      g.add(part(new ConeGeometry(0.7, 1.4, 10, 1, true).rotateZ(-Math.PI / 2), accent, 0.7, 6, 0));
      break;
    case 'testingTent':
      g.add(part(new ConeGeometry(2.8, 2.6, 4).rotateY(Math.PI / 4), lambert(0xe8f0ff), 0, 1.3, 0));
      g.add(part(new BoxGeometry(0.9, 0.9, 0.12), accent, 0, 1.6, 1.4));
      break;
    case 'fieldHospital':
      g.add(part(new BoxGeometry(6, 2.6, 4.5), lambert(0xf2f2f2), 0, 1.3, 0));
      g.add(part(new BoxGeometry(1.6, 0.5, 0.12), accent, 0, 2.0, 2.3), part(new BoxGeometry(0.5, 1.6, 0.12), accent, 0, 2.0, 2.3));
      break;
    case 'foodPoint':
      g.add(part(new BoxGeometry(4, 1, 2.4), CRATE, 0, 0.5, 0));
      g.add(part(new BoxGeometry(4.4, 0.15, 3), accent, 0, 2.2, 0), part(new BoxGeometry(0.15, 2.2, 0.15), WOOD, 2, 1.1, 1.3), part(new BoxGeometry(0.15, 2.2, 0.15), WOOD, -2, 1.1, 1.3));
      break;
    case 'requisition':
      g.add(part(new BoxGeometry(4.5, 2.2, 3.5), lambert(0x7d8a6e), 0, 1.1, 0));
      g.add(part(new BoxGeometry(1, 1, 1), CRATE, 2.8, 0.5, 1), part(new BoxGeometry(1, 1, 1), CRATE, 2.8, 0.5, -0.2), part(new BoxGeometry(1, 1, 1), CRATE, 2.8, 1.5, 0.4));
      g.add(part(new BoxGeometry(4.8, 0.2, 3.8), accent, 0, 2.3, 0));
      break;
    case 'generator':
      g.add(part(new BoxGeometry(1.8, 1.2, 1.2), METAL, 0, 0.6, 0));
      g.add(part(new CylinderGeometry(0.1, 0.12, 5, 6), METAL, 0, 2.5, 0), part(new BoxGeometry(1.2, 0.4, 0.6), accent, 0, 5, 0));
      break;
    case 'noiseTrap':
      g.add(part(new BoxGeometry(0.8, 0.6, 0.8), METAL, 0, 0.3, 0), part(new ConeGeometry(0.4, 0.7, 8, 1, true).rotateZ(-Math.PI / 2), accent, 0.5, 0.6, 0));
      break;
    case 'depot':
      g.add(part(new BoxGeometry(6, 2.6, 5), lambert(0x8f9a86), 0, 1.3, 0));
      g.add(part(new BoxGeometry(6.4, 0.3, 5.4), accent, 0, 2.75, 0));
      g.add(part(new BoxGeometry(1.2, 1.2, 1.2), CRATE, 3.9, 0.6, 1.4), part(new BoxGeometry(1.2, 1.2, 1.2), CRATE, 3.9, 0.6, -0.2));
      break;
  }
  return g;
}

/** Private cars, in a handful of ordinary paints. */
const CIVILIAN_PAINTS = [0x9aa3ad, 0x3d5a80, 0x8c2f39, 0xe0e0d8, 0x2f3e46, 0xb08d57];

export function buildCivilianCar(paint: number): Group {
  const g = new Group();
  g.add(part(new BoxGeometry(4.2, 0.85, 1.8), lambert(CIVILIAN_PAINTS[paint % CIVILIAN_PAINTS.length]), 0, 0.72, 0));
  g.add(part(new BoxGeometry(2.1, 0.65, 1.6), GLASS, -0.2, 1.45, 0));
  return g;
}

export function buildVehicle(kind: VehicleKind): Group {
  const g = new Group();
  if (kind === 'car') {
    g.add(part(new BoxGeometry(4.4, 0.9, 1.9), lambert(COLOR.car), 0, 0.75, 0));
    g.add(part(new BoxGeometry(2.3, 0.7, 1.7), GLASS, -0.2, 1.5, 0));
    g.add(part(new BoxGeometry(0.3, 0.18, 1.2), lambert(0x2f6bff, 0x2f6bff), -0.2, 1.95, 0));
  } else if (kind === 'apc') {
    g.add(part(new BoxGeometry(6, 2, 2.7), lambert(COLOR.apc), 0, 1.3, 0));
    g.add(part(new BoxGeometry(2.2, 0.8, 2.2), lambert(0x4a5838), -0.4, 2.6, 0));
    g.add(part(new BoxGeometry(1.8, 0.2, 0.2), METAL, 1.2, 2.7, 0));
  } else if (kind === 'lorry') {
    g.add(part(new BoxGeometry(1.8, 2.0, 2.3), lambert(COLOR.lorry), 2.9, 1.3, 0));
    g.add(part(new BoxGeometry(0.5, 0.8, 2.1), GLASS, 3.6, 1.75, 0));
    g.add(part(new BoxGeometry(5, 2.4, 2.5), lambert(0xd8d2c0), -0.7, 1.55, 0));
    g.add(part(new BoxGeometry(5.05, 0.3, 2.55), lambert(COLOR.lorry), -0.7, 2.2, 0));
  } else if (kind === 'van') {
    g.add(part(new BoxGeometry(5.6, 2.1, 2.2), lambert(COLOR.van), 0, 1.35, 0));
    g.add(part(new BoxGeometry(1.2, 0.8, 2.1), GLASS, 2.2, 1.85, 0));
    g.add(part(new BoxGeometry(3.6, 0.12, 2.25), lambert(0xf2c94c), -0.6, 1.5, 0));
  } else {
    g.add(part(new BoxGeometry(10, 2.4, 2.5), lambert(COLOR.bus), 0, 1.6, 0));
    g.add(part(new BoxGeometry(10.05, 0.75, 2.55), GLASS, 0, 2.0, 0));
    g.add(part(new BoxGeometry(10.1, 0.2, 2.6), lambert(0xf4f1ea), 0, 2.85, 0));
  }
  return g;
}

/** Your structures and vehicles as small models. */
export class Units {
  private readonly parent: Object3D;
  private readonly structures = new Map<number, Group>();
  private readonly vehicles = new Map<number, Group>();
  private readonly traffic = new Map<number, Group>();
  private structureVersion = -1;

  constructor(parent: Object3D) {
    this.parent = parent;
  }

  sync(w: World, marks: Sketch, zoom: number, animMs: number, selected: ReadonlySet<Vehicle>): void {
    if (w.structureVersion !== this.structureVersion) {
      this.structureVersion = w.structureVersion;
      this.syncStructures(w.structures);
    }
    this.syncVehicles(w, marks, zoom, selected);
    this.drawSirens(w, marks, zoom, animMs);
  }

  private syncStructures(list: Structure[]): void {
    const live = new Set<number>();
    for (const s of list) {
      if (s.dead) continue;
      live.add(s.id);
      // A building's siren is just the sound: its rings are drawn, but there's nothing to model.
      if (this.structures.has(s.id) || s.building >= 0) continue;
      const g = buildStructure(s.kind);
      g.position.set(s.x, 0, s.y);
      this.parent.add(g);
      this.structures.set(s.id, g);
    }
    for (const [id, g] of this.structures) {
      if (live.has(id)) continue;
      this.parent.remove(g);
      this.structures.delete(id);
    }
  }

  private syncVehicles(w: World, marks: Sketch, zoom: number, selected: ReadonlySet<Vehicle>): void {
    const px = 1 / zoom;
    const live = new Set<number>();
    for (const v of w.vehicles) {
      // Lorries are part of their transport route: the route is drawn, the lorry is not.
      if (v.dead || v.kind === 'lorry') continue;
      live.add(v.id);
      let g = this.vehicles.get(v.id);
      if (!g) {
        g = buildVehicle(v.kind);
        this.parent.add(g);
        this.vehicles.set(v.id, g);
      }
      g.position.set(v.x, 0, v.y);
      // Turn towards the new heading over a few frames rather than snapping.
      const target = -v.heading;
      const turn = Math.atan2(Math.sin(target - g.rotation.y), Math.cos(target - g.rotation.y));
      g.rotation.y += turn * VEHICLE_TURN_RATE;
      const length = v.kind === 'van' || v.kind === 'apc' ? 6 : 4.4;
      if (selected.has(v)) {
        marks.ring(v.x, v.y, length / 2 + 12 * px, 0.2, 2.5 * px, 0xffffff, 1);
        if (v.path && v.pathIndex < v.path.length) {
          const route: Pt[] = [[v.x, v.y]];
          for (let k = v.pathIndex; k < v.path.length; k++) route.push([w.grid.centreX(v.path[k]), w.grid.centreY(v.path[k])]);
          marks.line(route, 0.2, 2 * px, 0xffffff, 0.5, false, false);
        }
        if (v.pickup) marks.ring(v.pickup.x, v.pickup.y, 60, 0.2, 1.5 * px, COLOR.bus, 0.45);
        if (v.post) marks.ring(v.post.x, v.post.y, v.patrolRadius, 0.2, 2 * px, COLOR.car, 0.55, 96);
      }
      if (v.stranded) marks.disc(v.x, v.y, 3 + 4 * px, 0.25, COLOR.danger, 0.6, 16);
    }
    for (const [id, g] of this.vehicles) {
      if (live.has(id)) continue;
      this.parent.remove(g);
      this.vehicles.delete(id);
    }
    this.syncTraffic(w);
  }

  /** Private cars, drawn only where someone can see them. */
  private syncTraffic(w: World): void {
    const live = new Set<number>();
    for (const c of w.traffic) {
      if (c.dead) continue;
      live.add(c.id);
      let g = this.traffic.get(c.id);
      if (!g) {
        g = buildCivilianCar(c.paint);
        this.parent.add(g);
        this.traffic.set(c.id, g);
      }
      g.visible = w.visible[w.grid.cellAt(c.x, c.y)] === 1;
      g.position.set(c.x, 0, c.y);
      const target = -c.heading;
      g.rotation.y += Math.atan2(Math.sin(target - g.rotation.y), Math.cos(target - g.rotation.y)) * VEHICLE_TURN_RATE;
    }
    for (const [id, g] of this.traffic) {
      if (live.has(id)) continue;
      this.parent.remove(g);
      this.traffic.delete(id);
    }
  }

  private drawSirens(w: World, marks: Sketch, zoom: number, animMs: number): void {
    const px = 1 / zoom;
    for (const s of w.structures) {
      if (s.dead || s.kind !== 'siren') continue;
      for (const offset of [0, 0.5]) {
        const phase = ((animMs / SIREN_PULSE_MS + offset) % 1 + 1) % 1;
        marks.ring(s.x, s.y, 4 + phase * SIREN_REACH_M, 0.2, 2.5 * px, STRUCTURE_COLOR.siren, 1 - phase);
      }
    }
  }
}

