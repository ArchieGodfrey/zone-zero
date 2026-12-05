import type { Renderer } from '../../render/renderer.ts';
import type { Point } from '../../game/core/types.ts';
import type { Sim } from '../../game/sim.ts';
import type { AbilityId } from '../../game/features/abilities/types.ts';
import type { ToolDock } from '../features/tools.ts';
import type { Selection } from './selection.ts';

const DRAG_PX = 6;
const PICK_SQUAD_PX = 20;
const ZOOM_PER_WHEEL = 0.0015;
const ROTATE_PER_PX = 0.006;
const TILT_PER_PX = 0.004;
const KEY_PAN_PX = 14;

type Drag = { button: 0 | 2; x: number; y: number; lastX: number; lastY: number; moved: boolean; box: boolean };

/**
 * Mouse, touch and keys: left-drag pans, the wheel or a pinch zooms, right-drag turns and tilts.
 * A click selects a squad, a building or a district; right-click sends the selected squads there;
 * Shift-drag boxes squads. With a tool armed (1–4), a click uses it there, or a drag for a
 * barricade; Shift keeps the tool armed.
 */
export class Controls {
  private readonly renderer: Renderer;
  private readonly sim: Sim;
  private readonly selection: Selection;
  private drag: Drag | null = null;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private readonly held = new Set<string>();
  private readonly boxEl: HTMLElement;
  private readonly tools: ToolDock;
  onPause: () => void = () => {};
  /** Where the pointer is on the ground, for tool previews. */
  hover: Point | null = null;
  /** A barricade being dragged out. */
  line: { from: Point; to: Point } | null = null;

  constructor(canvas: HTMLCanvasElement, renderer: Renderer, sim: Sim, selection: Selection, tools: ToolDock) {
    this.renderer = renderer;
    this.sim = sim;
    this.selection = selection;
    this.tools = tools;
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
    this.hover = this.renderer.screenToGround(e.clientX, e.clientY);
    const d = this.drag;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX) d.moved = true;
    if (!d.moved) return;
    if (d.button === 0 && this.tools.armed === 'barricade') {
      this.line = { from: this.renderer.screenToGround(d.x, d.y), to: this.hover };
      return;
    }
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
    if (d.button === 0 && this.tools.armed) {
      this.useTool(this.tools.armed, d, e);
      return;
    }
    if (d.box && d.moved) {
      this.boxEl.hidden = true;
      this.boxSelect(d.x, d.y, e.clientX, e.clientY);
      return;
    }
    if (d.moved) {
      if (d.button === 2) this.renderer.snapRotation();
      return;
    }
    if (d.button === 0) this.click(e.clientX, e.clientY, e.shiftKey);
    else if (this.tools.armed) this.tools.arm(null);
    else this.order(e.clientX, e.clientY);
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

  private useTool(id: AbilityId, d: Drag, e: PointerEvent): void {
    const at = this.renderer.screenToGround(e.clientX, e.clientY);
    let done = false;
    if (id === 'barricade') {
      const from = this.line?.from ?? this.renderer.screenToGround(d.x, d.y);
      this.line = null;
      done = this.sim.apply({ kind: 'barricade', from, to: at });
    } else if (!d.moved) {
      done = this.sim.apply({ kind: id, at });
    }
    if (done && !e.shiftKey) this.tools.arm(null);
  }

  /** A squad under the pointer, else a building, else the district there. */
  private click(px: number, py: number, add: boolean): void {
    const squad = this.squadAt(px, py);
    if (squad !== undefined) {
      const ids = add ? [...this.selection.squads, squad] : [squad];
      this.selection.selectSquads(ids);
      return;
    }
    const w = this.sim.world;
    const building = this.renderer.buildingAt(px, py);
    if (building) {
      const place = building.kind === 'home' ? w.city.homes[building.id] : w.city.shelters[building.id];
      this.selection.selectBuilding(building, place.district);
      return;
    }
    const g = this.renderer.screenToGround(px, py);
    const cell = w.grid.cellAt(g.x, g.y);
    const district = cell >= 0 ? w.city.districtOf[cell] : -1;
    if (district >= 0) this.selection.selectDistrict(district);
    else this.selection.clear();
  }

  private order(px: number, py: number): void {
    if (this.selection.squads.size === 0) return;
    const to = this.renderer.screenToGround(px, py);
    this.sim.apply({ kind: 'move', squads: [...this.selection.squads], to });
  }

  private squadAt(px: number, py: number): number | undefined {
    let best: number | undefined;
    let bestD = PICK_SQUAD_PX;
    for (const s of this.sim.world.squads.list) {
      if (s.dead) continue;
      const p = this.renderer.groundToScreen(s.x, s.y);
      const d = Math.hypot(p.x - px, p.y - py);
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
    } else if (this.tools.keyFor(key)) this.tools.toggle(this.tools.keyFor(key) as AbilityId);
    else if (key === 'q') this.renderer.rotate(-1);
    else if (key === 'e') this.renderer.rotate(1);
    else if (key === 'f') this.renderer.fit();
    else if (key === 'v') this.renderer.setView(!this.renderer.isometric);
    else if (key === 'escape') {
      if (this.tools.armed) this.tools.arm(null);
      else this.selection.clear();
    }
  }
}
