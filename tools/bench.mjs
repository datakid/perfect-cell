import { writeFileSync, mkdirSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAMILIES } from '../tests/gen/lp.mjs';
import { sheetOf } from '../tests/bench/sheets.mjs';
import { build } from '../src/engine/model/build.js';
import { solve } from '../src/engine/solve.js';
import * as legacy from '../tests/oracle/legacy.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RUNS = 3;
const COMPARE_LIMIT = 40000;
const RATIO = 1.25;
const SLACK_MS = 100;
const LONG_RUN_MS = 3000;

export const TARGETS = [
  { family: 'cover', args: [1, 20, 45, 4], limit: 400 },
  { family: 'transport', args: [1, 6, 8], limit: 150 },
  { family: 'degenerate', args: [1, 30, 60], limit: 200 },
  { family: 'blend', args: [1, 60, 80], limit: 400 },
  { family: 'cover', args: [1, 100, 300, 4], limit: 2500 },
  { family: 'randomSparse', args: [1, 100, 400, 6], limit: 6000 },
  { family: 'transport', args: [1, 25, 40], limit: 6000 },
  { family: 'planning', args: [1, 125, 4], limit: 6000 }
];

export const ASPIRATIONS = [
  { family: 'cover', args: [1, 500, 2000, 4], limit: 200 },
  { family: 'randomSparse', args: [1, 500, 2000, 6], limit: 200 }
];

export function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export const allowed = original => Math.max(RATIO * original, original + SLACK_MS);

const app = text => solve(build(text));
const old = text => legacy.solve(legacy.build(text));
const now = () => performance.now();

function timed(run, text, clock) {
  const started = clock();
  const result = run(text);
  return { result, ms: clock() - started };
}

const agree = (a, b) => a.status === b.status && (a.status !== 'optimal' || Math.abs(a.f - b.f) <= 1e-6 * Math.max(1, Math.abs(a.f)));

export function measure(entry, runs = RUNS, engines = {}) {
  const { app: run = app, original: reference = old, clock = now } = engines;
  const problem = FAMILIES[entry.family](...entry.args);
  const text = sheetOf(problem);
  const times = [];
  let last = null;
  for (let i = 0; i < runs; i++) {
    const t = timed(run, text, clock);
    times.push(t.ms);
    last = t.result;
    if (t.ms > LONG_RUN_MS) break;
  }
  const compared = problem.n * problem.rows.length <= COMPARE_LIMIT;
  const before = compared ? timed(reference, text, clock) : null;
  const ms = median(times);
  const withinOriginal = before === null || ms <= allowed(before.ms);
  return {
    family: entry.family,
    args: entry.args,
    n: problem.n,
    m: problem.rows.length,
    status: last.status,
    trust: last.trust ?? null,
    objective: last.status === 'optimal' ? last.f : null,
    ms: Math.round(ms),
    runs: times.map(t => Math.round(t)),
    originalMs: before ? Math.round(before.ms) : null,
    allowedMs: before ? Math.round(allowed(before.ms)) : null,
    agreesWithOriginal: before ? agree(last, before.result) : null,
    limit: entry.limit,
    met: last.status === 'optimal' && ms <= entry.limit && withinOriginal
  };
}

export function machine() {
  const list = cpus();
  return { node: process.version, platform: platform(), arch: arch(), cpu: list.length ? list[0].model : 'unknown', cores: list.length };
}

export function runBench({ targets = TARGETS, aspirations = ASPIRATIONS, runs = RUNS, engines = {} } = {}) {
  const results = targets.map(t => measure(t, runs, engines));
  const reach = aspirations.map(t => measure(t, 1, engines));
  const consistent = [...results, ...reach].every(r => r.agreesWithOriginal !== false);
  return { machine: machine(), runs, results, aspirations: reach, ok: results.every(r => r.met) && consistent };
}

function format(report) {
  const line = r => [r.family + ' ' + r.args.slice(1).join('x'), r.n + 'x' + r.m, r.status, r.trust, r.ms + ' ms', 'limit ' + r.limit + ' ms', r.originalMs === null ? 'no original' : 'original ' + r.originalMs + ' ms, allowed ' + r.allowedMs, r.met ? 'met' : 'NOT MET'].join('  ');
  return ['BENCH', ...report.results.map(line), 'ASPIRATIONS (reported, not gating)', ...report.aspirations.map(line), 'RESULT=' + (report.ok ? 'PASS' : 'FAIL')].join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = runBench();
  const out = join(ROOT, 'tests', 'bench', 'last.json');
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  console.log(format(report));
  process.exit(report.ok ? 0 : 1);
}
