import { test, eq, ok } from '../lib/t.mjs';
import { median, measure, machine, runBench, allowed, TARGETS, ASPIRATIONS } from '../../tools/bench.mjs';
import { sheetOf } from '../bench/sheets.mjs';
import { FAMILIES } from '../gen/lp.mjs';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';
import { Budget } from '../../src/engine/budget.js';

const small = { family: 'blend', args: [1, 12, 16], limit: 10000 };
const answer = (status = 'optimal', f = 5) => ({ status, f, trust: 'exact' });

function clockOf(steps) {
  let t = 0;
  let calls = 0;
  let k = 0;
  return () => {
    if (calls++ % 2 === 1) t += steps[Math.min(k++, steps.length - 1)];
    return t;
  };
}

const engines = (steps, app = () => answer(), original = () => answer()) => {
  let calls = 0;
  const clock = clockOf(steps);
  return { app: text => (calls++, app(text)), original, clock, count: () => calls };
};

test('bench: the median of odd and even lists, in any order, without touching the input', () => {
  eq(median([3, 1, 2]), 2);
  eq(median([4, 1, 3, 2]), 2.5);
  eq(median([7]), 7);
  const list = [5, 1, 3];
  median(list);
  eq(list, [5, 1, 3]);
});

test('bench: the stated target set covers each problem family and the large aspirations stay aspirations', () => {
  eq([...new Set(TARGETS.map(t => t.family))].sort(), ['blend', 'cover', 'degenerate', 'planning', 'randomSparse', 'transport']);
  ok(TARGETS.every(t => t.limit > 0 && Array.isArray(t.args)));
  eq(TARGETS[0].args.slice(1, 3), [20, 45]);
  eq(ASPIRATIONS.map(a => [a.family, a.args[1], a.args[2], a.limit]), [['cover', 500, 2000, 200], ['randomSparse', 500, 2000, 200]]);
});

test('bench: a sheet may take its size or 100 ms more than the original, whichever is larger', () => {
  eq(allowed(10), 110);
  eq(allowed(100), 200);
  eq(allowed(400), 500);
  eq(allowed(1000), 1250);
  eq(allowed(0), 100);
});

test('bench: the sheet written for a problem has the optimum of the problem, for every family', () => {
  const cases = [['transport', [3, 3, 4]], ['planning', [3, 3, 2]], ['cover', [4, 6, 10, 3]], ['randomSparse', [5, 6, 10, 3]], ['blend', [6, 6, 8]], ['degenerate', [7, 6, 10]]];
  for (const [family, args] of cases) {
    const problem = FAMILIES[family](...args);
    const direct = solveLP({ ...problem, budget: new Budget(1e9) });
    const viaSheet = solve(build(sheetOf(problem)));
    eq(viaSheet.status, direct.status, family);
    if (direct.status === 'optimal') ok(Math.abs(viaSheet.f - direct.f) <= 1e-6 * Math.max(1, Math.abs(direct.f)), family + ' value ' + viaSheet.f + ' against ' + direct.f);
  }
});

test('bench: negative, unit and missing coefficients, bounds and the goal are written as the sheet language reads them', () => {
  const text = sheetOf({ n: 3, rows: [{ a: [1, -2, 0], op: '<=', b: 4 }, { a: [0, 0, 0], op: '>=', b: -1 }], lo: [0, -Infinity, 1], hi: [5, 2, Infinity], c: [-1, 0, 2.5] });
  eq(text.split('\n'), ['minimize -x1 + 2.5 x3', 'x1 - 2 x2 <= 4', '0 >= -1', 'x1 between 0 and 5', 'x2 <= 2', 'x3 >= 1']);
});

test('bench: a measurement reports size, status, trust, median and runs and compares the app with the original', () => {
  const r = measure(small, 3);
  eq([r.family, r.n, r.m, r.status], ['blend', 12, 16, 'optimal']);
  eq(r.runs.length, 3);
  eq(r.ms, Math.round(median(r.runs)));
  eq(r.agreesWithOriginal, true);
  ok(Number.isFinite(r.objective) && r.originalMs !== null && r.allowedMs >= 100);
  ok(r.trust === 'exact' || r.trust === 'verified');
});

test('bench: the time of the app is the median of its runs and each run is timed alone', () => {
  const e = engines([10, 30, 20, 5]);
  const r = measure({ ...small, limit: 1000 }, 3, e);
  eq(r.runs, [10, 30, 20]);
  eq(r.ms, 20);
  eq(r.originalMs, 5);
  eq(e.count(), 3);
});

test('bench: a run longer than three seconds is not repeated, and one of exactly three seconds is', () => {
  const long = engines([3001, 5]);
  const once = measure({ ...small, limit: 1e6 }, 3, long);
  eq(once.runs, [3001]);
  eq(long.count(), 1);
  const edge = engines([3000, 3000, 3000, 5]);
  const three = measure({ ...small, limit: 1e6 }, 3, edge);
  eq(three.runs, [3000, 3000, 3000]);
  eq(edge.count(), 3);
});

test('bench: the app is met at exactly the allowed time and not a millisecond later', () => {
  const at = measure({ ...small, limit: 1e6 }, 1, engines([200, 100]));
  eq([at.allowedMs, at.ms, at.met], [200, 200, true]);
  const past = measure({ ...small, limit: 1e6 }, 1, engines([201, 100]));
  eq(past.met, false);
  const ratio = measure({ ...small, limit: 1e6 }, 1, engines([1250, 1000]));
  eq(ratio.met, true);
  const over = measure({ ...small, limit: 1e6 }, 1, engines([1251, 1000]));
  eq(over.met, false);
});

test('bench: the stated limit holds even when the original is slow', () => {
  const at = measure({ ...small, limit: 300 }, 1, engines([300, 10000]));
  eq(at.met, true);
  const past = measure({ ...small, limit: 300 }, 1, engines([301, 10000]));
  eq(past.met, false);
});

test('bench: an answer that is not optimal is not met, however fast', () => {
  const r = measure(small, 1, engines([1, 1], () => answer('infeasible', null), () => answer('infeasible', null)));
  eq([r.status, r.objective, r.met], ['infeasible', null, false]);
});

test('bench: big problems skip the original and are held to their own limit', () => {
  const big = { family: 'transport', args: [1, 25, 40], limit: 50 };
  const refuse = () => {
    throw new Error('the original must not run');
  };
  const r = measure(big, 1, engines([40], () => answer(), refuse));
  eq([r.originalMs, r.allowedMs, r.agreesWithOriginal, r.met], [null, null, null, true]);
  const slow = measure(big, 1, engines([51], () => answer(), refuse));
  eq(slow.met, false);
});

test('bench: a different status or objective from the original is reported as a disagreement', () => {
  eq(measure(small, 1, engines([1, 1], () => answer('optimal', 5), () => answer('optimal', 6))).agreesWithOriginal, false);
  eq(measure(small, 1, engines([1, 1], () => answer('optimal', 5), () => answer('infeasible', null))).agreesWithOriginal, false);
  eq(measure(small, 1, engines([1, 1], () => answer('optimal', 5), () => answer('optimal', 5 + 1e-9))).agreesWithOriginal, true);
  eq(measure(small, 1, engines([1, 1], () => answer('optimal', 5), () => answer('optimal', 5 + 1e-4))).agreesWithOriginal, false);
  eq(measure(small, 1, engines([1, 1], () => answer('infeasible', null), () => answer('unbounded', null))).agreesWithOriginal, false);
  eq(measure(small, 1, engines([1, 1], () => answer('optimal', 5), () => answer('unbounded', 5))).agreesWithOriginal, false);
});

test('bench: a report is ok only when every target is met and every answer agrees', () => {
  const fast = () => engines([1, 1, 1, 1, 1, 1, 1, 1]);
  const good = runBench({ targets: [small], aspirations: [], runs: 1, engines: fast() });
  eq(good.ok, true);
  eq(good.runs, 1);
  eq(good.aspirations, []);
  eq(Object.keys(good.machine).sort(), ['arch', 'cores', 'cpu', 'node', 'platform']);
  const bad = runBench({ targets: [{ ...small, limit: 0 }], aspirations: [], runs: 1, engines: fast() });
  eq(bad.ok, false);
  const aspiration = runBench({ targets: [small], aspirations: [{ ...small, limit: 0 }], runs: 1, engines: fast() });
  eq(aspiration.ok, true);
  eq(aspiration.aspirations[0].met, false);
  const split = runBench({ targets: [small], aspirations: [], runs: 1, engines: { ...fast(), original: () => answer('optimal', 6) } });
  eq(split.ok, false);
  let originals = 0;
  const later = { ...fast(), original: () => answer('optimal', originals++ === 0 ? 5 : 6) };
  const aspirationSplit = runBench({ targets: [small], aspirations: [small], runs: 1, engines: later });
  eq(aspirationSplit.results[0].agreesWithOriginal, true);
  eq(aspirationSplit.aspirations[0].agreesWithOriginal, false);
  eq(aspirationSplit.ok, false);
});

test('bench: the machine description names the runtime', () => {
  const m = machine();
  eq(m.node, process.version);
  ok(m.cores >= 1 && typeof m.cpu === 'string');
});
