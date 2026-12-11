import { test, eq, ok, near } from '../lib/t.mjs';
import { median, measure, machine, runBench, TARGETS, ASPIRATIONS } from '../../tools/bench.mjs';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';

const small = { family: 'blend', args: [1, 12, 16], limit: 10000 };

test('bench: the median of odd and even lists, in any order, without touching the input', () => {
  eq(median([3, 1, 2]), 2);
  eq(median([4, 1, 3, 2]), 2.5);
  eq(median([7]), 7);
  const list = [5, 1, 3];
  median(list);
  eq(list, [5, 1, 3]);
});

test('bench: the stated target set covers each problem family at the stated sizes and the plan target is an aspiration', () => {
  eq([...new Set(TARGETS.map(t => t.family))].sort(), ['blend', 'cover', 'degenerate', 'planning', 'randomSparse', 'transport']);
  ok(TARGETS.every(t => t.limit > 0 && Array.isArray(t.args)));
  eq(ASPIRATIONS.map(a => [a.family, a.args[1], a.args[2], a.limit]), [['cover', 500, 2000, 200], ['randomSparse', 500, 2000, 200]]);
});

test('bench: a measurement reports the size, the status, the median and runs, and checks the answer against the plain core and the old core', () => {
  const r = measure(small, 3);
  eq([r.family, r.n, r.m, r.status], ['blend', 12, 16, 'optimal']);
  eq(r.runs.length, 3);
  eq(r.ms, Math.round(median(r.runs)));
  eq([r.agreesWithoutPresolve, r.agreesWithTableau, r.met], [true, true, true]);
  ok(Number.isFinite(r.objective) && r.tableauMs !== null && r.withoutPresolveMs >= 0);
});

test('bench: a target that is too tight is reported as not met', () => {
  const r = measure({ ...small, limit: 0 }, 1);
  eq(r.met, false);
});

test('bench: big problems skip the old core', () => {
  const r = measure({ family: 'transport', args: [1, 25, 40], limit: 10000 }, 1);
  eq([r.tableauMs, r.agreesWithTableau], [null, null]);
});

test('bench: a report is ok only when every target is met and the answers agree', () => {
  const good = runBench({ targets: [small], aspirations: [], runs: 1 });
  eq(good.ok, true);
  eq(good.runs, 1);
  eq(good.aspirations, []);
  eq(Object.keys(good.machine).sort(), ['arch', 'cores', 'cpu', 'node', 'platform']);
  const bad = runBench({ targets: [{ ...small, limit: 0 }], aspirations: [], runs: 1 });
  eq(bad.ok, false);
  const aspiration = runBench({ targets: [small], aspirations: [{ ...small, limit: 0 }], runs: 1 });
  eq(aspiration.ok, true);
  eq(aspiration.aspirations[0].met, false);
});

test('bench: the machine description names the runtime', () => {
  const m = machine();
  eq(m.node, process.version);
  ok(m.cores >= 1 && typeof m.cpu === 'string');
  near(m.cores, m.cores, 0);
});

test('bench: the solver can be swapped, each measurement uses the presolve path, the plain core and the old core in that order', () => {
  const calls = [];
  const solve = p => {
    calls.push([p.core ?? 'tableau', Boolean(p.presolve)]);
    return solveLP(p);
  };
  measure(small, 2, solve);
  eq(calls, [['revised', true], ['revised', true], ['revised', false], ['tableau', false]]);
  const counted = [];
  runBench({ targets: [small], aspirations: [small], runs: 3, solve: p => (counted.push(1), solveLP(p)) });
  eq(counted.length, 5 + 3);
});

test('bench: disagreements between cores, or a core that does not finish, fail the report', () => {
  const skew = flag => p => {
    const r = solveLP(p);
    const bad = flag === 'presolve' ? p.presolve : flag === 'tableau' ? !p.core : false;
    return bad ? { ...r, f: r.f + 1 } : r;
  };
  const plainSkew = runBench({ targets: [small], aspirations: [], runs: 1, solve: skew('presolve') });
  eq([plainSkew.results[0].agreesWithoutPresolve, plainSkew.ok], [false, false]);
  const tableauSkew = runBench({ targets: [small], aspirations: [], runs: 1, solve: skew('tableau') });
  eq([tableauSkew.results[0].agreesWithTableau, tableauSkew.ok], [false, false]);
  const statusSkew = runBench({ targets: [small], aspirations: [], runs: 1, solve: p => (p.core === 'revised' && !p.presolve ? { status: 'infeasible', f: null } : solveLP(p)) });
  eq([statusSkew.results[0].agreesWithoutPresolve, statusSkew.ok], [false, false]);
  const unfinished = runBench({ targets: [small], aspirations: [], runs: 1, solve: p => ({ ...solveLP(p), status: 'limit' }) });
  eq([unfinished.results[0].met, unfinished.ok], [false, false]);
  const aspirationSkew = runBench({ targets: [small], aspirations: [small], runs: 1, solve: skew('presolve') });
  eq(aspirationSkew.ok, false);
});
