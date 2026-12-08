import { OrthographicCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';

/** Matches the classic isometric look: ground squashed to 0.58 of its depth. */
export const ISO_ELEVATION = Math.asin(0.58);
const TOP_ELEVATION = Math.PI / 2;
const MIN_ELEVATION = (22 * Math.PI) / 180;
/** Within this of straight down, the view is treated as the 2D map. */
const TOP_SNAP_RAD = (4 * Math.PI) / 180;
/** The isometric view is turned 45° on top of the player's own rotation. */
const ISO_AZIMUTH = Math.PI / 4;
const DISTANCE = 8000;
const ELEVATION_MS = 380;

const GROUND = new Plane(new Vector3(0, 1, 0), 0);

/**
 * An orthographic camera orbiting a ground target. Ground metres map to three.js as x → x,
 * y (south) → z, height → y. Zoom is screen pixels per metre, as it was in the 2D renderer.
 */
export class CameraRig {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 1, DISTANCE * 2.5);
  target = { x: 0, y: 0 };
  zoom = 1;
  angle = 0;
  iso = true;
  elevation = ISO_ELEVATION;
  width = 1;
  height = 1;
  private elevationFrom = ISO_ELEVATION;
  private elevationElapsed = ELEVATION_MS;
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly hit = new Vector3();
  private readonly scratch = new Vector3();

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.update();
  }

  setIso(iso: boolean): void {
    if (iso === this.iso) return;
    this.iso = iso;
    this.elevationFrom = this.elevation;
    this.elevationElapsed = 0;
  }

  /**
   * Tilts freely between a low 3D angle and straight down; the view counts as top-down near the
   * top. Cancels any running tilt animation.
   */
  tiltBy(radians: number): void {
    this.elevationElapsed = ELEVATION_MS;
    this.elevation = Math.min(TOP_ELEVATION, Math.max(MIN_ELEVATION, this.elevation + radians));
    this.iso = this.elevation < TOP_ELEVATION - TOP_SNAP_RAD;
  }

  /** Eases back to the starting 3D tilt. */
  resetTilt(): void {
    this.iso = true;
    this.elevationFrom = this.elevation;
    this.elevationElapsed = 0;
  }

  /** Animates the tilt between the two views; returns true while it is still moving. */
  advance(dtMs: number): boolean {
    if (this.elevationElapsed >= ELEVATION_MS) return false;
    this.elevationElapsed += dtMs;
    const k = Math.min(1, this.elevationElapsed / ELEVATION_MS);
    const e = 1 - (1 - k) ** 3;
    const to = this.iso ? ISO_ELEVATION : TOP_ELEVATION;
    this.elevation = this.elevationFrom + (to - this.elevationFrom) * e;
    return true;
  }

  /** Azimuth of the view. The isometric 45° turn eases out as the camera tilts to top-down, so 2D is north-up. */
  get heading(): number {
    const isoShare = Math.min(1, (TOP_ELEVATION - this.elevation) / (TOP_ELEVATION - ISO_ELEVATION));
    return ISO_AZIMUTH * isoShare + this.angle;
  }

  update(): void {
    const cam = this.camera;
    const halfW = this.width / 2 / this.zoom;
    const halfH = this.height / 2 / this.zoom;
    cam.left = -halfW;
    cam.right = halfW;
    cam.top = halfH;
    cam.bottom = -halfH;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const ce = Math.cos(this.elevation);
    const se = Math.sin(this.elevation);
    cam.position.set(this.target.x + s * ce * DISTANCE, se * DISTANCE, this.target.y + c * ce * DISTANCE);
    cam.up.set(-s * se, ce, -c * se);
    cam.lookAt(this.target.x, 0, this.target.y);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  toScreen(x: number, y: number, z = 0): { x: number; y: number } {
    const v = this.scratch.set(x, z, y).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.width, y: ((1 - v.y) / 2) * this.height };
  }

  toGround(px: number, py: number): { x: number; y: number } {
    this.ndc.set((px / this.width) * 2 - 1, 1 - (py / this.height) * 2);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const p = this.raycaster.ray.intersectPlane(GROUND, this.hit);
    return p ? { x: p.x, y: p.z } : { x: this.target.x, y: this.target.y };
  }

  ray(px: number, py: number): Raycaster {
    this.ndc.set((px / this.width) * 2 - 1, 1 - (py / this.height) * 2);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return this.raycaster;
  }

  /** Ground metres visible across the screen diagonal, for culling and level of detail. */
  get reach(): number {
    return Math.hypot(this.width, this.height) / 2 / this.zoom / Math.max(0.3, Math.sin(this.elevation));
  }
}
