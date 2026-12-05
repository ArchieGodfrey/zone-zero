import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { cityPeople, peopleIn } from '../../src/game/features/city/queries.ts';
import { newSim } from '../helpers.ts';

describe('city', () => {
  it('splits the town into neighbouring districts that cover its land', () => {
    const w = newSim().world;
    assert.ok(w.city.districts.length >= 6);
    for (const d of w.city.districts) {
      assert.ok(d.cells > 0 && d.neighbours.length > 0, `${d.name} touches another district`);
      for (const n of d.neighbours) assert.ok(w.city.districts[n].neighbours.includes(d.id), 'neighbours are mutual');
    }
    const open = [...w.city.districtOf].filter((k) => k >= 0).length;
    assert.ok(open > w.grid.w * w.grid.h * 0.5);
  });

  it('houses everyone, every building in a district, the command post at a public building', () => {
    const w = newSim().world;
    assert.ok(w.city.startPopulation > 0);
    const all = cityPeople(w);
    assert.equal(all.healthy + all.infected + all.sick, w.city.startPopulation);
    const byDistrict = w.city.districts.reduce((n, d) => n + peopleIn(w, d).healthy + peopleIn(w, d).infected + peopleIn(w, d).sick, 0);
    assert.equal(byDistrict, w.city.startPopulation);
    assert.ok(w.city.shelters.some((s) => s.kind === 'hospital'));
    const police = w.city.shelters.find((s) => s.kind === 'police');
    assert.ok(police && police.doors.some((d) => w.grid.centreX(d) === w.city.hq.x && w.grid.centreY(d) === w.city.hq.y));
  });
});
