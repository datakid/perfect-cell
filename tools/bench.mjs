import { writeFileSync, mkdirSync } from 'node:fs';
import { cpus, platform, arch } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAMILIES } from '../tests/gen/lp.mjs';
import { solveLP } from '../src/engine/solvers/lp/interface.js';
import { Budget } from '../src/engine/budget.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RUNS = 3;
const WORK_CAP = 4e9;
const COMPARE_LIMIT = 40000;

export const TARGETS = [
  { family: 'transport', args: [1, 25, 40], limit: 300 },
  { family: 'planning', args: [1, 125, 4], limit: 1500 },
  { family: 'cover', args: [1, 100, 300, 4], limit: 250 },
  { family: 'cover', args: [1, 200, 600, 4], limit: 1000 },
  { family: 'randomSparse', args: [1, 100, 400, 6], limit: 300 },
  { family: 'randomSparse', args: [1, 200, 800, 6], limit: 1500 },
  { family: 'blend', args: [1, 60, 80], limit: 50 },
  { family: 'degenerate', args: [1, 30, 60], limit: 50 }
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

function timed(problem, options, solve) {
  const started = performance.now();
  const result = solve({ ...problem, ...options, budget: new Budget(WORK_CAP) });
  return { result, ms: performance.now() - started };
}

export function measure(entry, runs = RUNS, solve = solveLP) {
  const problem = FAMILIES[entry.family](...entry.args);
  const times = [];
  let last = null;
  for (let i = 0; i < runs; i++) {
    const t = timed(problem, { core: 'revised', presolve: true }, solve);
    times.push(t.ms);
    last = t.result;
  }
  const plain = timed(problem, { core: 'revised' }, solve);
  const small = problem.n * problem.rows.length <= COMPARE_LIMIT;
  const old = small ? timed(problem, {}, solve) : null;
  const objective = last.status === 'optimal' ? last.f : null;
  const agrees = (a, b) => a.status === b.status && (a.status !== 'optimal' || Math.abs(a.f - b.f) <= 1e-9 * Math.max(1, Math.abs(a.f)));
  return {
    family: entry.family,
    args: entry.args,
    n: problem.n,
    m: problem.rows.length,
    status: last.status,
    objective,
    ms: Math.round(median(times)),
    runs: times.map(t => Math.round(t)),
    withoutPresolveMs: Math.round(plain.ms),
    tableauMs: old ? Math.round(old.ms) : null,
    agreesWithoutPresolve: agrees(last, plain.result),
    agreesWithTableau: old ? agrees(last, old.result) : null,
    limit: entry.limit,
    met: last.status === 'optimal' && median(times) <= entry.limit
  };
}

export function machine() {
  const list = cpus();
  return { node: process.version, platform: platform(), arch: arch(), cpu: list.length ? list[0].model : 'unknown', cores: list.length };
}

export function runBench({ targets = TARGETS, aspirations = ASPIRATIONS, runs = RUNS, solve = solveLP } = {}) {
  const results = targets.map(t => measure(t, runs, solve));
  const reach = aspirations.map(t => measure(t, 1, solve));
  const consistent = [...results, ...reach].every(r => r.agreesWithoutPresolve && r.agreesWithTableau !== false);
  return { machine: machine(), runs, results, aspirations: reach, ok: results.every(r => r.met) && consistent };
}

function format(report) {
  const line = r => [r.family + ' ' + r.args.slice(1).join('x'), r.n + 'x' + r.m, r.status, r.ms + ' ms', 'limit ' + r.limit + ' ms', r.met ? 'met' : 'NOT MET', r.tableauMs === null ? '' : 'tableau ' + r.tableauMs + ' ms'].join('  ');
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
