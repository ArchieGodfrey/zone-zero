import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CITIES, dailyChallenge } from '../src/map/daily.ts';
import { sizeForMiles, specFromParams } from '../src/map/loader.ts';
import { convertOsm, type OsmElement } from '../src/map/osm.ts';

const area = { lat: 50, lon: 0, size: 400 };
const DEG = 0.0005;

function squareWay(lat: number, lon: number, tags: Record<string, string>): OsmElement {
  const ring = [
    { lat: lat + DEG, lon: lon - DEG },
    { lat: lat + DEG, lon: lon + DEG },
    { lat: lat - DEG, lon: lon + DEG },
    { lat: lat - DEG, lon: lon - DEG },
    { lat: lat + DEG, lon: lon - DEG },
  ];
  return { type: 'way', geometry: ring, tags };
}

describe('convertOsm', () => {
  it('attaches a POI node to the building it sits in', () => {
    const map = convertOsm(
      [
        squareWay(50, 0, { building: 'yes' }),
        { type: 'node', lat: 50, lon: 0, tags: { amenity: 'hospital', name: 'St Elsewhere' } },
      ],
      area,
      { id: 't', name: 'T' },
    );
    assert.equal(map.buildings[0].poi, 'hospital');
    assert.equal(map.buildings[0].name, 'St Elsewhere');
    assert.equal(map.pois.length, 0);
  });

  it('tags the largest building inside POI grounds', () => {
    const grounds = squareWay(50, 0, { amenity: 'school' });
    grounds.geometry = grounds.geometry?.map((p) => ({ lat: 50 + (p.lat - 50) * 4, lon: p.lon * 4 }));
    const small = squareWay(50.0002, 0.0002, { building: 'yes' });
    small.geometry = small.geometry?.map((p) => ({ lat: 50.0002 + (p.lat - 50.0002) / 4, lon: 0.0002 + (p.lon - 0.0002) / 4 }));
    const map = convertOsm([grounds, small, squareWay(50, 0, { building: 'school' })], area, { id: 't', name: 'T' });
    assert.deepEqual(map.buildings.map((b) => b.poi), [undefined, 'school']);
  });

  it('keeps unmatched POIs as markers and ignores tag values on Object.prototype', () => {
    const map = convertOsm(
      [
        { type: 'node', lat: 50, lon: 0, tags: { shop: 'supermarket' } },
        { type: 'node', lat: 50, lon: 0, tags: { amenity: 'constructor' } },
        { type: 'way', geometry: [{ lat: 50, lon: 0 }, { lat: 50.001, lon: 0 }], tags: { highway: 'toString' } },
      ],
      area,
      { id: 't', name: 'T' },
    );
    assert.deepEqual(map.pois.map((p) => p.kind), ['supermarket']);
    assert.equal(map.roads.length, 0);
  });

  it('keeps names on vehicle roads but not footpaths', () => {
    const line = [
      { lat: 50, lon: 0 },
      { lat: 50.001, lon: 0 },
    ];
    const map = convertOsm(
      [
        { type: 'way', geometry: line, tags: { highway: 'residential', name: 'Micklegate' } },
        { type: 'way', geometry: line, tags: { highway: 'footway', name: 'Snickelway' } },
      ],
      area,
      { id: 't', name: 'T' },
    );
    assert.deepEqual(map.roads.map((r) => r.name), ['Micklegate', undefined]);
  });
});

describe('daily challenge', () => {
  it('is the same for everyone on a given date', () => {
    assert.deepEqual(dailyChallenge('2026-12-04'), dailyChallenge('2026-12-04'));
    assert.notEqual(dailyChallenge('2026-12-04').seed, dailyChallenge('2026-12-05').seed);
  });

  it('visits every city before repeating', () => {
    const start = Date.UTC(2026, 0, 1);
    const names = new Set<string>();
    for (let d = 0; d < CITIES.length; d++) {
      const date = new Date(start + d * 86_400_000).toISOString().slice(0, 10);
      names.add(dailyChallenge(date).city.name);
    }
    assert.equal(names.size, CITIES.length);
  });
});

describe('map specs', () => {
  it('reads each kind of URL', () => {
    assert.deepEqual(specFromParams(new URLSearchParams('map=york')), { kind: 'bundled', id: 'york' });
    assert.deepEqual(specFromParams(new URLSearchParams('daily=2026-12-04')), { kind: 'daily', date: '2026-12-04' });
    assert.deepEqual(specFromParams(new URLSearchParams('q=YO1 7HH&miles=0.7')), { kind: 'search', query: 'YO1 7HH', miles: 0.75 });
    assert.equal(specFromParams(new URLSearchParams('')), null);
  });

  it('treats the mile range as the final zone radius', () => {
    assert.equal(sizeForMiles(0.5), 1600);
  });
});
