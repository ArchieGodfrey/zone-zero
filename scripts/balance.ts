import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import type { MapData } from '../src/map/types.ts';
import { runScenario, type RunSummary } from './harness.ts';

/**
 * Runs many seeds at once, one worker thread per core, and prints a table plus totals.
 * `npm run balance -- --seeds 16 --minutes 90 [--no-autopilot]`
 */

interface Job {
  map: MapData;
  seeds: number[];
  minutes: number;
  autopilot: boolean;
}

if (!isMainThread) {
  const job = workerData as Job;
  for (const seed of job.seeds) {
    parentPort?.postMessage(runScenario({ map: job.map, seed, minutes: job.minutes, autopilot: job.autopilot }));
  }
} else {
  const { values } = parseArgs({
    options: {
      map: { type: 'string', default: 'york' },
      seeds: { type: 'string', default: '16' },
      from: { type: 'string', default: '1' },
      minutes: { type: 'string', default: '90' },
      'no-autopilot': { type: 'boolean', default: false },
    },
  });
  const path = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'maps', `${values.map}.json`);
  const map = JSON.parse(await readFile(path, 'utf8')) as MapData;
  const count = Number(values.seeds);
  const seeds = Array.from({ length: count }, (_, i) => Number(values.from) + i);
  const workers = Math.min(availableParallelism(), count);
  const started = performance.now();
  console.log(`${count} seeds on ${workers} threads, up to ${values.minutes} game minutes each…`);

  const results: RunSummary[] = [];
  await Promise.all(
    Array.from({ length: workers }, (_, k) => {
      const job: Job = {
        map,
        seeds: seeds.filter((_, i) => i % workers === k),
        minutes: Number(values.minutes),
        autopilot: !values['no-autopilot'],
      };
      return new Promise<void>((resolve, reject) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: job });
        worker.on('message', (r: RunSummary) => {
          results.push(r);
          console.log(`  seed ${String(r.seed).padStart(3)}: ${r.status.padEnd(7)} day ${r.day} at ${r.seconds}s, score ${r.score}`);
        });
        worker.on('error', reject);
        worker.on('exit', () => resolve());
      });
    }),
  );

  results.sort((a, b) => a.seed - b.seed);
  console.table(results);
  const won = results.filter((r) => r.status === 'won').length;
  const lost = results.filter((r) => r.status === 'lost').length;
  const mean = (f: (r: RunSummary) => number) => (results.reduce((n, r) => n + f(r), 0) / results.length).toFixed(1);
  console.log(
    `won ${won}/${results.length}, lost ${lost}, unfinished ${results.length - won - lost}; ` +
      `mean score ${mean((r) => r.score)}, mean day reached ${mean((r) => r.day)}, ` +
      `mean ${mean((r) => r.msPerSimSecond)} ms per sim-second; ${((performance.now() - started) / 1000).toFixed(0)}s wall clock`,
  );
}
