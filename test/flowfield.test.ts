import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BUILDING, Grid, ROAD } from '../src/map/grid.ts';
import { FlowField, UNREACHED, type BarricadeRule } from '../src/game/core/flowfield.ts';
import { findPath } from '../src/game/core/pathfind.ts';

function roadGrid(cells: number): Grid {
  const grid = new Grid(cells * 3);
  grid.terrain.fill(ROAD);
  grid.setZone(grid.zone);
  return grid;
}

const at = (grid: Grid, x: number, y: number) => y * grid.w + x;

describe('FlowField', () => {
  it('costs 10 per straight road step and 14 per diagonal', () => {
    const grid = roadGrid(10);
    const field = new FlowField(grid, 'block');
    field.compute([at(grid, 0, 0)]);
    assert.equal(field.dist[at(grid, 1, 0)], 10);
    assert.equal(field.dist[at(grid, 1, 1)], 14);
    assert.equal(field.next(at(grid, 2, 2)), at(grid, 1, 1));
  });

  it('never cuts diagonally between two blocked cells', () => {
    const grid = roadGrid(10);
    grid.terrain[at(grid, 1, 0)] = BUILDING;
    grid.terrain[at(grid, 0, 1)] = BUILDING;
    grid.setZone(grid.zone);
    const field = new FlowField(grid, 'block');
    field.compute([at(grid, 0, 0)]);
    assert.equal(field.dist[at(grid, 1, 1)], UNREACHED);
  });

  const wallCases: { rule: BarricadeRule; reachable: boolean; minCost: number }[] = [
    { rule: 'block', reachable: false, minCost: 0 },
    { rule: 'bash', reachable: true, minCost: 600 },
    { rule: 'ignore', reachable: true, minCost: 0 },
  ];
  for (const { rule, reachable, minCost } of wallCases) {
    it(`treats a barricade wall per the '${rule}' rule`, () => {
      const grid = roadGrid(10);
      for (let y = 0; y < grid.h; y++) grid.barricade[at(grid, 5, y)] = 30;
      const field = new FlowField(grid, rule);
      field.compute([at(grid, 1, 1)]);
      const d = field.dist[at(grid, 8, 4)];
      assert.equal(d !== UNREACHED, reachable);
      if (reachable) assert.ok(d >= minCost + 60, `cost ${d}`);
    });
  }

  it('treats cells outside the zone as solid', () => {
    const grid = roadGrid(10);
    grid.setZone({ x0: 0, y0: 0, x1: 5, y1: 5 });
    const field = new FlowField(grid, 'block');
    field.compute([at(grid, 0, 0)]);
    assert.notEqual(field.dist[at(grid, 4, 4)], UNREACHED);
    assert.equal(field.dist[at(grid, 6, 6)], UNREACHED);
    assert.ok(grid.isEdge(at(grid, 4, 2)));
  });
});

describe('findPath', () => {
  it('routes around a building', () => {
    const grid = roadGrid(10);
    for (let y = 0; y < 8; y++) grid.terrain[at(grid, 5, y)] = BUILDING;
    grid.setZone(grid.zone);
    const path = findPath(grid, at(grid, 0, 0), at(grid, 9, 0));
    assert.ok(path);
    assert.equal(path.at(-1), at(grid, 9, 0));
    assert.ok(path.some((c) => c === at(grid, 5, 8) || c === at(grid, 5, 9)));
  });

  it('returns null when the goal is walled off', () => {
    const grid = roadGrid(10);
    for (let y = 0; y < grid.h; y++) grid.terrain[at(grid, 5, y)] = BUILDING;
    grid.setZone(grid.zone);
    assert.equal(findPath(grid, at(grid, 0, 0), at(grid, 9, 0)), null);
  });
});
