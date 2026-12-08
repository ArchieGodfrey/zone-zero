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
import { CLOSE_ZOOM } from './render/agents.ts';
import { districtNear } from './game/features/city/queries.ts';
import { squadsReady } from './game/features/squads/queries.ts';
import { el } from './ui/dom.ts';
import { DistrictPanel } from './ui/features/district.ts';
import { DistrictLabels } from './ui/features/labels.ts';
import { CommandPanel } from './ui/features/command.ts';
import { HomePanel } from './ui/features/home.ts';
import { HospitalCard } from './ui/features/hospital.ts';
import { SquadsPanel } from './ui/features/squads.ts';
import { StationCard, StationPins, Timetable } from './ui/features/station.ts';
import { navigate, showMenu } from './ui/menu.ts';
import { Controls } from './ui/shell/controls.ts';
import { Overlays } from './ui/shell/overlays.ts';
import { Selection } from './ui/shell/selection.ts';
import { Placement } from './ui/shell/placement.ts';
import { Toasts } from './ui/shell/toasts.ts';
import { Pointers } from './ui/shell/pointers.ts';
import { SamplingBars } from './ui/shell/sampling.ts';
import { HealthBars } from './ui/shell/health.ts';
import { StrikeCountdowns } from './ui/shell/strikes.ts';
import { centreCard } from './ui/shell/cardfocus.ts';
import { TopBar } from './ui/shell/topbar.ts';
import { installTooltips } from './ui/tooltip.ts';
import './style.css';
import './ui/game.css';

/** Frames slower than this are treated as this long, so a stall doesn't fast-forward the outbreak. */
const MAX_FRAME_S = 0.25;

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
  renderer.fit();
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
  const placement = new Placement(el('placing'), renderer.canvas);
  const controls = new Controls(renderer.canvas, renderer, sim, selection, placement);
  const labels = new DistrictLabels(sim);
  const district = new DistrictPanel(el('district-panel'), sim, selection);
  const command = new CommandPanel(el('command'), sim, selection, loaded.map.name, placement);
  const home = new HomePanel(el('home-panel'), sim, selection);
  const hospitalCard = new HospitalCard(el('hospital-card'), sim, selection);
  const squads = new SquadsPanel(el('squads-panel'), sim, selection, placement);
  squads.onPatrol = () => command.open('army');
  const stationCard = new StationCard(el('station-card'), sim, selection);
  const stationPins = new StationPins(el('station-pins'));
  stationPins.onPick = (id) => selection.selectLine(id);
  // The timetable and, under it, the district card share a column down the right.
  const rightCol = document.createElement('div');
  rightCol.className = 'right-col';
  el('district-panel').before(rightCol);
  rightCol.append(el('district-panel'));
  const timetableRoot = document.createElement('aside');
  timetableRoot.className = 'game-ui panel timetable';
  timetableRoot.hidden = true;
  rightCol.prepend(timetableRoot);
  const timetable = new Timetable(timetableRoot);
  timetable.onPick = (id) => {
    selection.selectLine(id);
    const stop = w.transport.lines[id].stop;
    renderer.flyTo(stop.x, stop.y);
  };
  const toasts = new Toasts(el('toasts'));
  const pointers = new Pointers(el('pointers'));
  const sampling = new SamplingBars(el('sampling'));
  const healthRoot = document.createElement('div');
  healthRoot.className = 'game-ui health-bars';
  el('sampling').after(healthRoot);
  const health = new HealthBars(healthRoot);
  const strikesRoot = document.createElement('div');
  strikesRoot.className = 'game-ui health-bars';
  healthRoot.after(strikesRoot);
  const strikes = new StrikeCountdowns(strikesRoot);
  pointers.onGo = (x, y, id) => {
    renderer.flyTo(x, y);
    selection.selectHome(id);
  };
  topBar.onCure = () => command.open('cure');
  hospitalCard.onCure = () => command.open('cure');
  const openLab = () => {
    const near = w.city.shelters.filter((s) => s.kind === 'hospital' && !s.overrun).sort((a, b) => Math.hypot(a.x - w.city.hq.x, a.y - w.city.hq.y) - Math.hypot(b.x - w.city.hq.x, b.y - w.city.hq.y))[0];
    if (!near) return;
    selection.selectHospital(near.id);
    renderer.flyTo(near.x, near.y);
  };
  topBar.onOpenLab = openLab;
  command.onOpenLab = openLab;
  topBar.onVirus = () => command.open('virus');
  command.onFly = (x, y) => renderer.flyTo(x, y);
  command.onDistrict = (id) => renderer.flyTo(w.city.districts[id].x, w.city.districts[id].y);
  command.onAllDistricts = () => renderer.fit();
  district.menuOpen = () => command.isOpen;
  district.onOpen = () => command.fold();
  command.onSquad = (id) => {
    selection.selectSquads([id]);
    const s = w.squads.list.find((q) => q.id === id);
    if (s) renderer.flyTo(s.x, s.y);
  };
  controls.onHospital = (id) => selection.selectHospital(id);
  controls.onZombie = (district) => {
    selection.selectDistrict(district);
    command.open('army');
  };
  const overlays = new Overlays(sim, loaded.title, loaded.dailyKey);
  overlays.onRetry = () => (location.search === scenario() ? location.reload() : (location.search = scenario()));
  overlays.onMenu = () => (location.search = '');
  overlays.anchor = (x, y) => renderer.groundToScreen(x, y);
  toasts.onFocus = (x, y) => {
    renderer.flyTo(x, y);
    // An alert about a station opens its card.
    const line = w.transport.lines.findIndex((l) => l.stop.x === x && l.stop.y === y);
    if (line >= 0) selection.selectLine(line);
  };
  toasts.onOpen = (kind) => {
    if (kind === 'cure') command.open('cure');
    else if (kind === 'hospitals') renderer.overview();
    else if (kind === 'virus') command.open('virus');
    else if (kind === 'squad') command.open('army');
    else renderer.fit();
  };
  toasts.onSendSquad = (district) =>
    squadsReady(w) > 0 ? sim.apply({ kind: 'team', district, team: 'car' }) : sim.apply({ kind: 'queue', job: { kind: 'team', district, team: 'car' } });
  const stationAt = (x: number, y: number) => w.transport.lines.findIndex((l) => l.stop.x === x && l.stop.y === y);
  toasts.onHold = (x, y) => stationAt(x, y) >= 0 && sim.apply({ kind: 'hold', line: stationAt(x, y) });
  toasts.onIncident = (id, act) => sim.apply({ kind: 'incident', id, answer: act ? 'act' : 'leave' });
  toasts.onScreen = (x, y) => stationAt(x, y) >= 0 && sim.apply({ kind: 'screen', line: stationAt(x, y) });

  // Turned or tilted off the starting view, a button in the corner brings it back.
  const recentre = document.createElement('button');
  recentre.className = 'game-ui recentre';
  recentre.innerHTML = '<svg viewBox="0 0 16 16"><path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9M2.5 2v2.6h2.6"/></svg><span>Recentre</span>';
  recentre.hidden = true;
  recentre.addEventListener('click', () => renderer.recentre());
  document.body.append(recentre);

  if (import.meta.env.DEV) Object.assign(window, { __zoneZero: { sim, renderer, selection } });

  let speed = 1;
  let resume = 1;
  // The first samples bring every hospital's lab marker up: pull out so they can all be seen.
  let labsShown = w.cure.announced;
  const setSpeed = (s: number) => {
    if (s > 0) resume = s;
    speed = s;
    topBar.speed = s;
  };
  topBar.onSpeed = setSpeed;
  controls.onPause = () => (w.status === 'briefing' ? overlays.begin() : setSpeed(speed === 0 ? resume : 0));

  /**
   * Up close, the card follows the district in the middle of the view: it changes whenever the view
   * moves into another district, unless a home, hospital or squads are open. A camera flight is
   * left to land first, and a district already picked keeps the way it was picked.
   */
  let centre = -1;
  const followView = () => {
    if (renderer.flying) return;
    if (renderer.zoom < CLOSE_ZOOM) {
      centre = -1;
      if (selection.byView) selection.clear();
      return;
    }
    const c = renderer.screenToGround(window.innerWidth / 2, window.innerHeight / 2);
    const d = districtNear(w, c.x, c.y);
    if (!d || d.id === centre) return;
    centre = d.id;
    if (selection.line !== null || selection.squads.size > 0) return;
    if (d.id === selection.district) return;
    selection.selectDistrict(d.id, true);
  };

  /** A card that has just opened waits a frame for its size, then the view centres on it. */
  let cardKey = '';
  let toCentre = false;
  const openCard = (): { card: HTMLElement; at: { x: number; y: number } } | null => {
    if (selection.home !== null) return { card: el('home-panel'), at: w.city.homes[selection.home] };
    if (selection.hospital !== null) {
      const door = w.city.shelters[selection.hospital].doors[0];
      return { card: el('hospital-card'), at: { x: w.grid.centreX(door), y: w.grid.centreY(door) } };
    }
    if (selection.line !== null) return { card: el('station-card'), at: w.transport.lines[selection.line].stop };
    return null;
  };
  const centreNewCard = () => {
    const key = `${selection.home}|${selection.hospital}|${selection.line}`;
    if (key !== cardKey) {
      cardKey = key;
      toCentre = openCard() !== null;
      return;
    }
    const open = toCentre ? openCard() : null;
    if (!open || open.card.hidden || open.card.offsetHeight === 0) return;
    toCentre = false;
    centreCard(renderer, open.card, open.at);
  };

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
    renderer.lens = command.lens;
    followView();
    renderer.frame(
      w,
      { district: selection.district, squads: selection.squads, hospital: selection.hospital, home: selection.home, line: selection.line, scientist: selection.scientist, aim: placement.aim, spot: placement.spot, picking: placement.order !== null && placement.order.kind !== 'direct', paused: speed === 0 || w.status !== 'running' },
      dt * 1000,
    );
    labels.update(renderer, selection.district);
    topBar.update();
    district.update();
    command.update();
    const toScreen = (x: number, y: number) => renderer.groundToScreen(x, y);
    home.update(toScreen);
    hospitalCard.update(toScreen);
    stationCard.update(toScreen);
    timetable.update(w, selection.line);
    stationPins.update(w, selection.line, toScreen, renderer.zoom >= CLOSE_ZOOM, selection.district);
    squads.update();
    toasts.update(w);
    if (w.cure.announced && !labsShown) {
      labsShown = true;
      renderer.overview();
    }
    centreNewCard();
    pointers.update(w, (x, y) => renderer.groundToScreen(x, y));
    sampling.update(w, (x, y, z) => renderer.groundToScreen(x, y, z));
    health.update(w, (x, y, z) => renderer.groundToScreen(x, y, z));
    strikes.update(w, toScreen);
    overlays.update();
    recentre.hidden = !renderer.turned;
  };
  requestAnimationFrame(tick);
}

void main();
