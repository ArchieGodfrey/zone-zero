import { isKnownCase } from '../../game/features/city/queries.ts';
import { HELI_ALT_M } from '../../render/vehicles.ts';
import { squadsReady } from '../../game/features/squads/queries.ts';
import type { Renderer } from '../../render/renderer.ts';
import type { Sim } from '../../game/sim.ts';
import type { Selection } from './selection.ts';
import type { Placement } from './placement.ts';
import { districtNear } from '../../game/features/city/queries.ts';

const DRAG_PX = 6;
const PICK_SQUAD_PX = 20;
const ZOOM_PER_WHEEL = 0.0015;
const ROTATE_PER_PX = 0.006;
const TILT_PER_PX = 0.004;
const KEY_PAN_PX = 14;

type Drag = { button: 0 | 2; x: number; y: number; lastX: number; lastY: number; moved: boolean; box: boolean };

/**
 * Mouse, touch and keys: left-drag pans, the wheel or a pinch zooms, right-drag turns and tilts.
 * A click selects a squad, one of the dead (the Army tab), a building or a district; right-click, or a tap away from picked squads, lets go;
 * Shift-drag boxes squads. A district's sign or any building in it selects the district (a
 * hospital, or a home with sick people in it, opens its own card); clicking the ground inside a
 * district toggles its selection, and ground outside every district lets go of everything.
 */
export class Controls {
  private readonly renderer: Renderer;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private drag: Drag | null = null;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private readonly held = new Set<string>();
  private readonly boxEl: HTMLElement;
  onPause: () => void = () => {};
  /** A hospital was clicked: its lab and the cure. */
  onHospital: (id: number) => void = () => {};
  /** One of the dead was clicked, in this district. */
  onZombie: (district: number) => void = () => {};

  private readonly placement: Placement;

  constructor(canvas: HTMLCanvasElement, renderer: Renderer, sim: Sim, selection: Selection, placement: Placement) {
    this.placement = placement;
    this.renderer = renderer;
    this.sim = sim;
    this.selection = selection;
    this.boxEl = document.createElement('div');
    this.boxEl.className = 'select-box';
    this.boxEl.hidden = true;
    document.body.append(this.boxEl);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
  }

  /** Keeps the camera gliding while pan keys are held. */
  update(): void {
    let dx = 0;
    let dy = 0;
    if (this.held.has('a') || this.held.has('arrowleft')) dx += KEY_PAN_PX;
    if (this.held.has('d') || this.held.has('arrowright')) dx -= KEY_PAN_PX;
    if (this.held.has('w') || this.held.has('arrowup')) dy += KEY_PAN_PX;
    if (this.held.has('s') || this.held.has('arrowdown')) dy -= KEY_PAN_PX;
    if (dx || dy) this.renderer.pan(dx, dy);
  }

  private onDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size > 1) {
        this.drag = null;
        return;
      }
    }
    if (e.button !== 0 && e.button !== 2) return;
    this.renderer.stopMotion();
    this.drag = { button: e.button, x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false, box: e.button === 0 && e.shiftKey };
  }

  private onMove(e: PointerEvent): void {
    if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) {
      if (this.touches.size === 2) this.pinch(e);
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (this.placement.order) {
      const g = this.renderer.screenToGround(e.clientX, e.clientY);
      this.placement.aimAt(this.sim.world, districtNear(this.sim.world, g.x, g.y)?.id ?? null, g);
    }
    const d = this.drag;
    if (!d && e.pointerType === 'mouse') {
      const g = this.renderer.screenToGround(e.clientX, e.clientY);
      this.renderer.hovered = districtNear(this.sim.world, g.x, g.y)?.id ?? null;
    }
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX) d.moved = true;
    if (!d.moved) return;
    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    if (d.box) this.showBox(d, e.clientX, e.clientY);
    else if (d.button === 0) this.renderer.pan(dx, dy);
    else {
      this.renderer.rotateBy(dx * ROTATE_PER_PX);
      this.renderer.tiltBy(dy * TILT_PER_PX);
    }
  }

  private onUp(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.box && d.moved) {
      this.boxEl.hidden = true;
      this.boxSelect(d.x, d.y, e.clientX, e.clientY);
      return;
    }
    if (d.moved) {
      if (d.button === 2) this.renderer.snapRotation();
      return;
    }
    if (this.placement.order) {
      if (d.button === 0) {
        const g = this.renderer.screenToGround(e.clientX, e.clientY);
        this.placement.aimAt(this.sim.world, districtNear(this.sim.world, g.x, g.y)?.id ?? null, g);
      }
      const action = d.button === 0 ? this.placement.action() : null;
      // Every squad out: a team order waits its turn in the queue.
      if (action?.kind === 'team' && squadsReady(this.sim.world) === 0) this.sim.apply({ kind: 'queue', job: { kind: 'team', district: action.district, team: action.team } });
      else if (action) this.sim.apply(action);
      this.placement.cancel();
      return;
    }
    if (d.button === 0) this.click(e.clientX, e.clientY, e.shiftKey);
    else this.deselect();
  }

  private onWheel(e: WheelEvent): void {
    e.preventDefault();
    this.renderer.zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * ZOOM_PER_WHEEL));
  }

  private pinch(e: PointerEvent): void {
    const [a, b] = [...this.touches.entries()];
    const other = a[0] === e.pointerId ? b[1] : a[1];
    const prev = this.touches.get(e.pointerId) as { x: number; y: number };
    const before = Math.hypot(prev.x - other.x, prev.y - other.y);
    const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
    if (before > 0) this.renderer.zoomAt((e.clientX + other.x) / 2, (e.clientY + other.y) / 2, after / before);
  }

  /** A squad under the pointer; else a district's sign or a building (a hospital or a sick home opens its own card); else the ground's district, toggled. */
  private click(px: number, py: number, add: boolean): void {
    const squad = this.squadAt(px, py);
    if (squad !== undefined) {
      this.selection.selectSquads(add ? [...this.selection.squads, squad] : [squad]);
      return;
    }
    // With squads picked, a tap anywhere else lets go of them.
    if (this.selection.squads.size > 0) {
      this.selection.clear();
      return;
    }
    const bubble = this.renderer.bubbleAt(px, py);
    if (bubble !== undefined) {
      this.selection.selectHome(bubble);
      return;
    }
    const zombie = this.zombieAt(px, py);
    if (zombie !== undefined) {
      this.onZombie(zombie);
      return;
    }
    const lab = this.renderer.labAt(px, py);
    if (lab !== undefined) {
      this.onHospital(lab);
      return;
    }
    const sign = this.renderer.nameAt(px, py);
    if (sign !== undefined) {
      this.toggleDistrict(sign);
      return;
    }
    const w = this.sim.world;
    const building = this.renderer.buildingAt(px, py);
    if (building?.kind === 'shelter' && w.city.shelters[building.id].kind === 'hospital') {
      this.onHospital(building.id);
      return;
    }
    const home = building?.kind === 'home' ? w.city.homes[building.id] : null;
    // Any home with something to act on opens its card, as its bubble does.
    if (building && home && !home.breached && (home.ill.length > 0 || home.suspect > 0 || isKnownCase(home))) {
      this.selection.selectHome(building.id);
      return;
    }
    if (building) {
      const place = building.kind === 'home' ? w.city.homes[building.id] : w.city.shelters[building.id];
      this.selection.selectDistrict(place.district);
      this.renderer.focusDistrict(place.district);
      return;
    }
    const ground = this.renderer.districtAt(px, py);
    if (ground !== undefined) {
      this.toggleDistrict(ground);
      return;
    }
    this.selection.clear();
  }

  /** Clicking the district you have picked lets go of it; clicking any other picks this one and flies to it. */
  private toggleDistrict(id: number): void {
    if (this.selection.district === id) this.selection.clear();
    else {
      this.selection.selectDistrict(id);
      this.renderer.focusDistrict(id);
    }
  }

  /** A right-click lets go of whatever is picked. */
  private deselect(): void {
    this.selection.clear();
  }

  /** The district of the zombie under the pointer, if any. */
  private zombieAt(px: number, py: number): number | undefined {
    const w = this.sim.world;
    let best: number | undefined;
    let bestD = PICK_SQUAD_PX * 0.7;
    for (const z of w.zombies.list) {
      if (z.dead) continue;
      const p = this.renderer.groundToScreen(z.x, z.y);
      const d = Math.hypot(p.x - px, p.y - py);
      const cell = w.grid.cellAt(z.x, z.y);
      if (d < bestD && cell >= 0 && w.city.districtOf[cell] >= 0) {
        bestD = d;
        best = w.city.districtOf[cell];
      }
    }
    return best;
  }

  private squadAt(px: number, py: number): number | undefined {
    let best: number | undefined;
    let bestD = PICK_SQUAD_PX;
    for (const s of this.sim.world.squads.list) {
      if (s.dead) continue;
      // A helicopter in the air is picked where it is drawn, up over the rooftops.
      const flying = s.team === 'heli' && s.parked === null;
      const p = this.renderer.groundToScreen(s.x, s.y, flying ? HELI_ALT_M : 0);
      // A helicopter is drawn larger, its rotor wide: it is picked from further off its middle.
      const d = Math.hypot(p.x - px, p.y - py) * (flying ? 0.6 : 1);
      if (d < bestD) {
        bestD = d;
        best = s.id;
      }
    }
    return best;
  }

  private showBox(d: Drag, x: number, y: number): void {
    const b = this.boxEl;
    b.hidden = false;
    b.style.left = `${Math.min(d.x, x)}px`;
    b.style.top = `${Math.min(d.y, y)}px`;
    b.style.width = `${Math.abs(x - d.x)}px`;
    b.style.height = `${Math.abs(y - d.y)}px`;
  }

  private boxSelect(x0: number, y0: number, x1: number, y1: number): void {
    const ids = this.sim.world.squads.list
      .filter((s) => {
        if (s.dead) return false;
        const p = this.renderer.groundToScreen(s.x, s.y);
        return p.x >= Math.min(x0, x1) && p.x <= Math.max(x0, x1) && p.y >= Math.min(y0, y1) && p.y <= Math.max(y0, y1);
      })
      .map((s) => s.id);
    if (ids.length) this.selection.selectSquads(ids);
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if ((e.target as HTMLElement).closest('input, textarea')) return;
    const key = e.key.toLowerCase();
    if (!down) {
      this.held.delete(key);
      return;
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      this.held.add(key);
      return;
    }
    if (key === ' ') {
      e.preventDefault();
      this.onPause();
    } else if (key === 'q') this.renderer.rotate(-1);
    else if (key === 'e') this.renderer.rotate(1);
    else if (key === 'f') this.renderer.fit();
    else if (key === 'v') this.renderer.setView(!this.renderer.isometric);
    else if (key === 'escape') {
      if (this.placement.order) this.placement.cancel();
      else this.selection.clear();
    }
  }
}
