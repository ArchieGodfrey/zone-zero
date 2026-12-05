/** What the player has selected: a district, some squads, or a hospital. Panels and the renderer read it. */
export class Selection {
  district: number | null = null;
  squads = new Set<number>();
  hospital: number | null = null;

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

  clear(): void {
    this.district = null;
    this.squads = new Set();
    this.hospital = null;
  }
}
