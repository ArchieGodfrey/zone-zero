import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { Sim, TICK } from './game/sim.ts';
import { buildGrid } from './map/grid.ts';
import { loadMap, paramsFor, specFromParams, type MapSpec } from './map/loader.ts';
import type { MapEntry } from './map/types.ts';
import { Renderer } from './render/renderer.ts';
import { el } from './ui/dom.ts';
import { DistrictPanel } from './ui/features/district.ts';
import { DistrictLabels } from './ui/features/labels.ts';
import { CityPanel } from './ui/features/city.ts';
import { HospitalMarkers } from './ui/features/hospitals.ts';
import { SquadsPanel } from './ui/features/squads.ts';
import { navigate, showMenu } from './ui/menu.ts';
import { Controls } from './ui/shell/controls.ts';
import { Overlays } from './ui/shell/overlays.ts';
import { Selection } from './ui/shell/selection.ts';
import { Toasts } from './ui/shell/toasts.ts';
import { TopBar } from './ui/shell/topbar.ts';
import { ToolDock } from './ui/features/tools.ts';
import { installTooltips } from './ui/tooltip.ts';
import './style.css';
import './ui/game.css';

/** Frames slower than this are treated as this long, so a stall doesn't fast-forward the outbreak. */
const MAX_FRAME_S = 0.25;
const START_ZOOM = 1;

async function main(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const bundled = await fetch('maps/index.json')
    .then((r) => (r.ok ? (r.json() as Promise<MapEntry[]>) : []))
    .catch(() => []);
  const spec = specFromParams(params);
  if (!spec) {
    showMenu(el('menu'), bundled, navigate);
    return;
  }
  await play(spec, Number(params.get('seed')) || null);
}

async function play(spec: MapSpec, seedParam: number | null): Promise<void> {
  const loading = el('loading');
  loading.hidden = false;
  const loaded = await loadMap(spec, seedParam, (text) => (loading.textContent = text));
  loading.textContent = 'Preparing the city…';
  await new Promise((r) => requestAnimationFrame(r));

  const sim = new Sim(loaded.map, buildGrid(loaded.map), loaded.seed);
  const w = sim.world;
  console.info(`map=${loaded.map.name} seed=${loaded.seed} (add &seed=${loaded.seed} to the URL to replay)`);
  const renderer = new Renderer(el('stage'), w);
  renderer.focus(w.infection.origin.x, w.infection.origin.y, START_ZOOM);
  loading.hidden = true;
  document.body.classList.add('playing');
  installTooltips();

  const scenario = () => {
    const p = paramsFor(spec);
    p.set('seed', String(loaded.seed));
    return `?${p.toString()}`;
  };
  const selection = new Selection();
  const topBar = new TopBar(sim);
  const tools = new ToolDock(el('tools'), sim);
  const controls = new Controls(renderer.canvas, renderer, sim, selection, tools);
  const labels = new DistrictLabels(el('stage'), sim);
  const district = new DistrictPanel(el('district-panel'), sim, selection);
  const squads = new SquadsPanel(el('squads-panel'), sim, selection);
  const toasts = new Toasts(el('toasts'));
  const city = new CityPanel(el('city-panel'), el('city-toggle'), sim);
  const hospitals = new HospitalMarkers(el('stage'), sim);
  const pickHospital = (id: number) => {
    const s = w.city.shelters[id];
    selection.selectBuilding({ kind: 'shelter', id }, s.district);
    renderer.flyTo(s.x, s.y);
  };
  hospitals.onPick = pickHospital;
  let hospitalTurn = 0;
  topBar.onCure = () => {
    const ids = hospitals.ids;
    if (ids.length === 0) return;
    pickHospital(ids[hospitalTurn++ % ids.length]);
  };
  const overlays = new Overlays(sim, loaded.title, loaded.dailyKey);
  overlays.onRetry = () => (location.search === scenario() ? location.reload() : (location.search = scenario()));
  overlays.onMenu = () => (location.search = '');
  labels.onPick = (id) => selection.selectDistrict(id);
  overlays.onBegin = () => selection.selectDistrict(w.infection.origin.district);
  toasts.onFocus = (x, y) => renderer.flyTo(x, y);
  toasts.onSendSquad = (x, y) => {
    const nearest = w.squads.list.filter((s) => !s.dead).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    return nearest ? sim.apply({ kind: 'move', squads: [nearest.id], to: { x, y } }) : sim.apply({ kind: 'squad', at: { x, y } });
  };

  if (import.meta.env.DEV) Object.assign(window, { __zoneZero: { sim, renderer, selection } });

  let speed = 1;
  let resume = 1;
  const setSpeed = (s: number) => {
    if (s > 0) resume = s;
    speed = s;
    topBar.speed = s;
  };
  topBar.onSpeed = setSpeed;
  controls.onPause = () => (w.status === 'briefing' ? overlays.begin() : setSpeed(speed === 0 ? resume : 0));

  let last = performance.now();
  let pending = 0;
  const tick = (now: number) => {
    requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, MAX_FRAME_S);
    last = now;
    pending += dt * speed;
    while (pending >= TICK) {
      sim.step(TICK);
      pending -= TICK;
    }
    controls.update();
    renderer.frame(
      w,
      { district: selection.district, squads: selection.squads, building: selection.building, paused: speed === 0 || w.status !== 'running', tool: tools.armed, hover: controls.hover, line: controls.line },
      dt * 1000,
    );
    labels.update(renderer, selection.district);
    hospitals.update(renderer);
    city.update();
    topBar.update();
    district.update();
    squads.update();
    tools.update();
    toasts.update(w);
    overlays.update();
  };
  requestAnimationFrame(tick);
}

void main();
