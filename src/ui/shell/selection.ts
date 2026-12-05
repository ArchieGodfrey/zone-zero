/** What the player has selected: a district, some squads, a hospital, or a sick home. Panels and the renderer read it. */
export class Selection {
  district: number | null = null;
  squads = new Set<number>();
  hospital: number | null = null;
  home: number | null = null;
  /** A way in from outside, by index into the transport lines. */
  line: number | null = null;
  /** The district was picked by looking at it up close, not by a click: zooming out lets it go. */
  byView = false;

  selectDistrict(id: number | null, byView = false): void {
    this.clear();
    this.district = id;
    this.byView = byView;
  }

  selectSquads(ids: number[]): void {
    this.clear();
    this.squads = new Set(ids);
  }

  selectHospital(id: number): void {
    this.clear();
    this.hospital = id;
  }

  selectLine(id: number): void {
    this.clear();
    this.line = id;
  }

  selectHome(id: number): void {
    this.clear();
    this.home = id;
  }

  clear(): void {
    this.district = null;
    this.squads = new Set();
    this.hospital = null;
    this.home = null;
    this.line = null;
    this.byView = false;
  }
}
