/** What the player has selected: a district, some squads, a hospital, or a sick home. Panels and the renderer read it. */
export class Selection {
  district: number | null = null;
  squads = new Set<number>();
  hospital: number | null = null;
  home: number | null = null;

  selectDistrict(id: number | null): void {
    this.clear();
    this.district = id;
  }

  selectSquads(ids: number[]): void {
    this.clear();
    this.squads = new Set(ids);
  }

  selectHospital(id: number): void {
    this.clear();
    this.hospital = id;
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
  }
}
