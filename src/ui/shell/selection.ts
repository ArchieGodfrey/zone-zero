import type { Kind } from '../../render/buildings.ts';

/** What the player has selected: a district, some squads, or a building. Panels and the renderer read it. */
export class Selection {
  district: number | null = null;
  squads = new Set<number>();
  building: { kind: Kind; id: number } | null = null;
  onChange: () => void = () => {};

  selectDistrict(id: number | null): void {
    this.district = id;
    this.squads.clear();
    this.building = null;
    this.onChange();
  }

  selectSquads(ids: number[]): void {
    this.squads = new Set(ids);
    this.district = null;
    this.building = null;
    this.onChange();
  }

  selectBuilding(b: { kind: Kind; id: number }, district: number): void {
    this.building = b;
    this.district = district;
    this.squads.clear();
    this.onChange();
  }

  clear(): void {
    this.district = null;
    this.squads.clear();
    this.building = null;
    this.onChange();
  }
}
