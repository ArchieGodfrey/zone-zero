import type { Controls } from './controls.ts';
import { resetPanels } from './drag.ts';
import { setSetting, settings, type Settings } from './settings.ts';

type Toggle = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

const TOGGLES: { key: Toggle; label: string; tip: string }[] = [
  { key: 'confirmPlacements', label: 'Confirm placements', tip: 'Builds and squads are drafted first, with their cost shown under your supplies. Enter confirms, Backspace undoes the last one.' },
  { key: 'followOrders', label: 'Follow new orders', tip: 'The camera pans to where a crew, squad or vehicle sets out from when you give an order.' },
  { key: 'routeArcs', label: 'Show routes', tip: 'Arcs from each crew, squad and vehicle to where it is headed.' },
  { key: 'shadows', label: 'Shadows', tip: 'Sun and moon shadows. Turn off if the game runs slowly.' },
  { key: 'ghosts', label: 'See people through buildings', tip: 'Faint silhouettes of anyone hidden behind a building.' },
  { key: 'alertArrows', label: 'Off-screen alert arrows', tip: 'Arrows at the screen edge pointing to urgent alerts you can’t see.' },
  { key: 'invertX', label: 'Invert camera turning', tip: 'Right-dragging left turns the view the other way.' },
];

const ZOOM_SPEEDS = [0.5, 0.75, 1, 1.5, 2];

/**
 * The ☰ menu: pauses the game while open, and holds the run controls and settings.
 */
export class GameMenu {
  private readonly root: HTMLElement;
  private readonly controls: Controls;
  private resumeSpeed = 1;

  constructor(root: HTMLElement, toggle: HTMLElement, controls: Controls, actions: { onRetry: () => void; onMenu: () => void; onTutorial: () => void }) {
    this.root = root;
    this.controls = controls;
    toggle.addEventListener('click', () => (this.isOpen ? this.close() : this.open()));
    root.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (target === root) return this.close();
      const button = target.closest<HTMLButtonElement>('button');
      if (!button) return;
      switch (button.dataset.action) {
        case 'resume':
          return this.close();
        case 'retry':
          if (confirm('Restart this scenario from the beginning, with the same seed?')) actions.onRetry();
          return;
        case 'menu':
          if (confirm('Leave this run and go back to the main menu?')) actions.onMenu();
          return;
        case 'reset-panels':
          resetPanels();
          return;
        case 'tutorial':
          this.close();
          actions.onTutorial();
          return;
      }
      if (button.dataset.zoom) {
        setSetting('zoomSpeed', Number(button.dataset.zoom));
        this.render();
      }
    });
    root.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.dataset.setting) setSetting(input.dataset.setting as Toggle, input.checked);
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        e.stopImmediatePropagation();
        this.close();
      }
    }, true);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  open(): void {
    this.resumeSpeed = this.controls.speed;
    this.controls.setSpeed(0);
    this.render();
    this.root.hidden = false;
  }

  close(): void {
    this.root.hidden = true;
    if (this.controls.speed === 0) this.controls.setSpeed(this.resumeSpeed);
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="card game-menu">
        <header><h2>Paused</h2><button class="link" data-action="resume" aria-label="Close">✕</button></header>
        <button class="primary" data-action="resume">Resume <kbd>Esc</kbd></button>
        <div class="row">
          <button data-action="retry" data-tip="Start this scenario again from the beginning, with the same seed and outbreak.">Restart scenario</button>
          <button data-action="menu" data-tip="Pick a different city or location.">Main menu</button>
        </div>
        <h3>Settings</h3>
        ${TOGGLES.map(
          (t) => `<label class="toggle" data-tip="${t.tip}"><input type="checkbox" data-setting="${t.key}"${settings[t.key] ? ' checked' : ''}><span>${t.label}</span></label>`,
        ).join('')}
        <div class="setting-row"><span>Zoom speed</span><div class="segmented">${ZOOM_SPEEDS.map(
          (z) => `<button data-zoom="${z}" class="${settings.zoomSpeed === z ? 'active' : ''}">${z}×</button>`,
        ).join('')}</div></div>
        <button class="link" data-action="tutorial">Show the tutorial again</button>
        <button class="link" data-action="reset-panels" data-tip="Panels can be moved by dragging their titles. This puts them all back.">Reset panel positions</button>
      </div>`;
  }
}
