import { loadMap, paramsFor, specFromParams, type MapSpec } from './map/loader.ts';
import type { MapEntry } from './map/types.ts';
import { Renderer } from './render/renderer.ts';
import { TICK } from './sim/config.ts';
import { alerts, type Hotspot } from './sim/hotspots.ts';
import { Sim } from './sim/sim.ts';
import { ArmyPanel } from './ui/army.ts';
import { CapabilitiesPanel } from './ui/capabilities.ts';
import { Hints } from './ui/hints.ts';
import { Briefing } from './ui/briefing.ts';
import { Controls } from './ui/controls.ts';
import { el } from './ui/dom.ts';
import { PanelFolder, watchScreen } from './ui/compact.ts';
import { StoryDrawer } from './ui/story.ts';
import { GroupStrip } from './ui/groups.ts';
import { Undo, undo } from './ui/undo.ts';
import { GameMenu } from './ui/gamemenu.ts';
import { Tutorial } from './ui/tutorial.ts';
import { totalCost } from './ui/drafts.ts';
import { PlanBar } from './ui/plan.ts';
import { baseList } from './sim/logistics.ts';
import { Tray } from './ui/tray.ts';
import { VirusPanel } from './ui/virus.ts';
import { PoliciesPanel } from './ui/policies.ts';
import { WardLabels } from './ui/wardlabels.ts';
import { DistrictBar } from './ui/districtbar.ts';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import { Hud } from './ui/hud.ts';
import { Inspector } from './ui/inspector.ts';
import { navigate, showMenu } from './ui/menu.ts';
import { Modal } from './ui/modal.ts';
import { OrderBar } from './ui/orders.ts';
import { recordScore } from './ui/records.ts';
import { TopBar } from './ui/topbar.ts';
import { Toasts } from './ui/toasts.ts';
import { installTooltips } from './ui/tooltip.ts';
import { topMenus } from './ui/topmenus.ts';
import './style.css';

const MAX_FRAME_S = 0.25;
const OUTBREAK_ZOOM = 2.2;
const ALERT_REFRESH_MS = 500;

async function main(): Promise<void> {
  watchScreen();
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
  loading.textContent = 'Preparing the cordon…';
  await new Promise((r) => requestAnimationFrame(r));

  const sim = Sim.replay(loaded.map, loaded.seed, [], 0);
  const w = sim.world;
  console.info(`map=${loaded.map.name} seed=${loaded.seed} (add &seed=${loaded.seed} to the URL to replay)`);

  const renderer = new Renderer(el('stage'), w);
  loading.hidden = true;
  document.body.classList.add('playing');
  installTooltips();

  let currentAlerts: Hotspot[] = [];
  let alertsAt = 0;
  const first = w.outbreaks[0];
  renderer.focus(first?.x ?? w.hq.x, first?.y ?? w.hq.y, OUTBREAK_ZOOM);

  const scenario = () => {
    const params = paramsFor(spec);
    params.set('seed', String(loaded.seed));
    return `?${params.toString()}`;
  };
  const retry = () => {
    if (location.search === scenario()) location.reload();
    else location.search = scenario();
  };
  const toMenu = () => (location.search = '');

  const controls = new Controls(renderer.canvas, renderer, sim, () => currentAlerts);
  const topBar = new TopBar();
  topBar.onSupplies = () => controls.toggleLayer('supplies');
  const hud = new Hud(sim, loaded.title, loaded.map.attribution, (x, y) => controls.flyTo(x, y));
  const hints = new Hints(el('hint'), sim);
  const tutorial = new Tutorial(el('tutorial'));
  tutorial.onStart = () => hints.reset();
  const gameMenu = new GameMenu(el('game-menu'), el('menu-toggle'), controls, { onRetry: retry, onMenu: toMenu, onTutorial: () => tutorial.start() });
  // Two kinds of panel: the story drawer on the left, and one selection panel on the right.
  const drawer = new StoryDrawer(el('panel'));
  const toasts = new Toasts(el('toasts'), el('feedback'), (x, y) => controls.flyTo(x, y));
  const inspector = new Inspector(el('inspector'), sim);
  const folder = new PanelFolder([el('inspector')], [], renderer.canvas);
  folder.onFoldAll = () => drawer.collapse(true);
  inspector.onFocus = (x, y) => controls.flyTo(x, y);
  inspector.onNewSubject = () => folder.open(el('inspector'));
  inspector.onBeginRoute = (from, resource) => controls.beginRoute(from, resource);
  inspector.onSelect = (selection) => controls.select(selection);
  el('escort-chip').addEventListener('click', () => controls.escortNow());
  el('survive').addEventListener('click', () => sim.surviveNight());
  const orders = new OrderBar(el('orders'), sim, controls, (x, y) => renderer.groundToScreen(x, y));
  const briefing = new Briefing(el('briefing'), sim, (x, y) => controls.flyTo(x, y));
  briefing.onReveal = () => drawer.show('briefing');
  briefing.onAvailable = (available) => drawer.setBriefing(available);
  const army = new ArmyPanel(el('army'), sim, (id) => controls.targetRequest(id));
  const virus = new VirusPanel(el('virus'), sim);
  const policies = new PoliciesPanel(el('policies'), sim);
  const capabilities = new CapabilitiesPanel(el('capabilities'), sim, (x, y) => controls.flyTo(x, y));
  army.onToggle = (open) => (open ? drawer.show('army') : drawer.collapse(true));
  capabilities.onToggle = (open) => (open ? drawer.show('capabilities') : drawer.collapse(true));
  controls.onToggleCapabilities = () => drawer.toggle('capabilities');
  const modal = new Modal(el('modal'), sim, {
    onRunEnded: (score) => recordScore(loaded.dailyKey, score),
    onRetry: retry,
    onMenu: toMenu,
  });
  controls.onChange = () => orders.update(true);
  // Dev builds only: lets scripts and the console poke at the running game.
  if (import.meta.env.DEV) Object.assign(window, { __zoneZero: { sim, renderer, controls, gameMenu } });
  controls.onToggleArmy = () => drawer.toggle('army');
  controls.onInfo = (subject) => {
    // Before the first day the briefing already covers the reported outbreaks.
    if (w.status === 'preparing' && subject.kind === 'alert' && subject.alert.kind === 'outbreak') briefing.reveal();
    else inspector.showInfo(subject);
  };
  controls.onMenu = () => gameMenu.open();
  renderer.setIncidentHandlers({
    onAlert: (alert) => controls.sendSelectedTo(alert.x, alert.y) || controls.onInfo({ kind: 'alert', alert }),
    onFind: (find) => controls.sendSelectedTo(find.x, find.y) || controls.onInfo({ kind: 'find', find }),
    onFocus: (x, y) => controls.flyTo(x, y),
    onPickBase: (ref) => controls.pickBase(ref),
    onOrder: (o) => controls.select({ kind: 'group', squads: [], vehicles: [], area: o.area }),
  });
  const plan = new PlanBar(el('plan'), controls);
  const undoBar = new Undo(sim);
  undo.current = undoBar;
  undoBar.onUndone = () => controls.select(null);
  const groupStrip = new GroupStrip(el('groups'), controls);
  const compass = el('compass').querySelector('i') as HTMLElement;
  const barMenu = topMenus(el('top-menu'), w, renderer, (x, y) => controls.flyTo(x, y));
  const tray = new Tray(el('tray'), sim, controls);
  const wardLabels = new WardLabels(el('stage'));
  const districtBar = new DistrictBar(el('district-bar'));
  wardLabels.onPick = (ward) => {
    inspector.showWard(ward);
    folder.open(el('inspector'));
  };
  wardLabels.onParty = (ward, size) => sim.sendParty(ward, size);
  controls.onTray = (kind) => tray.toggle(kind ?? tray.current);
  tray.onMore = () => drawer.show('capabilities');
  controls.onAgent = (subject) => inspector.showAgent(subject);
  el('army-toggle').addEventListener('click', () => drawer.toggle('army'));
  el('mission-mini').addEventListener('click', () => drawer.show('mission'));

  // The briefing is a pause: show it as one, and run at 1× once the response begins.
  controls.setSpeed(0);
  let wasPreparing = w.status === 'preparing';

  let pending = 0;
  let last = performance.now();
  const tick = (frameAt: number) => {
    requestAnimationFrame(tick);
    const deltaMS = Math.max(0, frameAt - last);
    last = frameAt;
    if (wasPreparing && w.status !== 'preparing' && controls.speed === 0) controls.setSpeed(1);
    wasPreparing = w.status === 'preparing';
    pending += Math.min(deltaMS / 1000, MAX_FRAME_S) * controls.speed;
    while (pending >= TICK) {
      sim.step(TICK);
      pending -= TICK;
    }
    const now = performance.now();
    if (now - alertsAt > ALERT_REFRESH_MS) {
      alertsAt = now;
      currentAlerts = alerts(w);
    }
    controls.update(deltaMS);
    renderer.frame(
      w,
      {
        debug: controls.debug,
        selection: controls.selection,
        alerts: currentAlerts,
        lasso: controls.lasso,
        lassoArea: controls.lassoArea,
        drafts: controls.drafts,
        routePreview: controls.routePreview,
        paused: controls.speed === 0,
        layer: controls.layer,
        bases: tray.current === 'units' || ['squad', 'car', 'van', 'bus'].includes(controls.tool) ? { list: baseList(w), chosen: controls.spawnFrom } : null,
      },
      deltaMS,
    );
    const planned = [...controls.drafts.map((d) => d.cost), ...(controls.hoverCost ? [controls.hoverCost] : [])];
    topBar.update(w, planned.length ? totalCost(planned) : null);
    plan.update(w);
    tray.update();
    hud.update();
    toasts.update(w);
    inspector.update(controls.selection);
    orders.update();
    wardLabels.update(w, renderer);
    districtBar.update(w, controls.selection, inspector.currentWard);
    briefing.update();
    army.setOpen(drawer.isOpen('army'));
    capabilities.setOpen(drawer.isOpen('capabilities'));
    // Politics and policies wait until there is more than one district to govern.
    const governing = w.wards.filter((k) => k.known).length > 1;
    for (const tab of ['army', 'policies']) {
      const b = document.querySelector<HTMLElement>(`[data-story="${tab}"]`);
      if (b && b.hidden === governing) b.hidden = !governing;
    }
    army.update();
    virus.update(drawer.isOpen('virus'));
    policies.update(drawer.isOpen('policies'));
    capabilities.update();
    undoBar.update();
    groupStrip.update();
    compass.style.transform = `rotate(${(-renderer.heading * 180) / Math.PI}deg)`;
    hints.update(el('tutorial').hidden === false || el('modal').hidden === false);
    barMenu.update();
    modal.update();
  };
  requestAnimationFrame(tick);
  // After the first frame, so the panels it points at are laid out.
  requestAnimationFrame(() => tutorial.offer());
}

main().catch((err: unknown) => {
  console.error(err);
  const loading = el('loading');
  loading.hidden = false;
  loading.classList.add('error');
  loading.innerHTML = '';
  loading.append(err instanceof Error ? err.message : String(err));
  const back = document.createElement('a');
  back.href = location.pathname;
  back.textContent = 'Back to the menu';
  loading.append(document.createElement('br'), back);
});
