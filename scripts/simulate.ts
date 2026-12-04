import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { MapData } from '../src/map/types.ts';
import { runScenario } from './harness.ts';

const { values } = parseArgs({
  options: {
    map: { type: 'string', default: 'york' },
    seed: { type: 'string', default: '1' },
    minutes: { type: 'string', default: '90' },
    report: { type: 'string', default: '120' },
    autopilot: { type: 'boolean', default: false },
  },
});

const path = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'maps', `${values.map}.json`);
const map = JSON.parse(await readFile(path, 'utf8')) as MapData;
const summary = runScenario({
  map,
  seed: Number(values.seed),
  minutes: Number(values.minutes),
  autopilot: values.autopilot,
  reportEvery: Number(values.report),
  log: (line) => console.log(line),
});
console.log(summary);
