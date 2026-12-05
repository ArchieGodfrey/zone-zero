import { isCompact } from './compact.ts';

export type StoryTab = 'briefing' | 'mission' | 'army' | 'policies' | 'virus' | 'capabilities' | 'log';

/**
 * The story drawer down the left: the briefing, how the run is going, the Army, capabilities and
 * the log, as tabs of one panel in the story style. It folds to a strip of tab icons at the edge.
 */
export class StoryDrawer {
  private readonly root: HTMLElement;
  tab: StoryTab = 'mission';
  collapsed = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.collapsed = isCompact();
    root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-story],[data-story-collapse]');
      if (!b) return;
      if (b.dataset.storyCollapse !== undefined) this.collapse(!this.collapsed);
      else this.toggle(b.dataset.story as StoryTab);
    });
    this.sync();
  }

  isOpen(tab: StoryTab): boolean {
    return !this.collapsed && this.tab === tab;
  }

  show(tab: StoryTab): void {
    this.tab = tab;
    this.collapsed = false;
    this.sync();
  }

  /** Opens a tab, or folds the drawer if that tab is already showing. */
  toggle(tab: StoryTab): void {
    if (this.isOpen(tab)) this.collapse(true);
    else this.show(tab);
  }

  collapse(collapsed: boolean): void {
    this.collapsed = collapsed;
    this.sync();
  }

  /** The briefing tab exists only before the response begins. */
  setBriefing(available: boolean): void {
    const button = this.root.querySelector<HTMLElement>('[data-story="briefing"]');
    if (button) button.hidden = !available;
    if (!available && this.tab === 'briefing') {
      // Once the response begins a small screen gets its map back.
      this.tab = 'mission';
      if (isCompact()) this.collapsed = true;
      this.sync();
    }
  }

  private sync(): void {
    this.root.classList.toggle('collapsed', this.collapsed);
    this.root.dataset.tab = this.tab;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-story]')) b.classList.toggle('active', !this.collapsed && b.dataset.story === this.tab);
    for (const body of this.root.querySelectorAll<HTMLElement>('[data-body]')) body.hidden = this.collapsed || body.dataset.body !== this.tab;
  }
}
