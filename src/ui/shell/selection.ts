/** What the player has selected: a district, some squads, a hospital, or a sick home. Panels and the renderer read it. */
export class Selection {
  district: number | null = null;
  squads = new Set<number>();
  hospital: number | null = null;
  home: number | null = null;
  /** A way in from outside, by index into the transport lines. */
  line: number | null = null;
  /** A scientist out in the city, by id: their way there and back is drawn. */
  scientist: number | null = null;
  /** The district was picked by looking at it up close, not by a click: zooming out lets it go. */
  byView = false;

  /** A district: by a click, letting go of everything else; or by looking at it, keeping any home or hospital card open. */
  selectDistrict(id: number | null, byView = false): void {
    const keep = byView ? { home: this.home, hospital: this.hospital, scientist: this.scientist } : null;
    this.clear();
    this.district = id;
    this.byView = byView;
    if (keep) Object.assign(this, keep);
  }

  selectSquads(ids: number[]): void {
    this.clear();
    this.squads = new Set(ids);
  }

  /** A hospital's card opens over it; the district card stays as it was. */
  selectHospital(id: number): void {
    this.squads = new Set();
    this.line = null;
    this.home = null;
    this.scientist = null;
    this.hospital = id;
  }

  selectScientist(id: number): void {
    this.squads = new Set();
    this.line = null;
    this.hospital = null;
    this.home = null;
    this.scientist = id;
  }

  selectLine(id: number): void {
    this.clear();
    this.line = id;
  }

  /** A home's card opens over it; the district card stays as it was. */
  selectHome(id: number): void {
    this.squads = new Set();
    this.line = null;
    this.hospital = null;
    this.scientist = null;
    this.home = id;
  }

  clear(): void {
    this.district = null;
    this.squads = new Set();
    this.hospital = null;
    this.home = null;
    this.line = null;
    this.scientist = null;
    this.byView = false;
  }
}
