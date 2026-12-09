import { test, eq, ok, near } from '../lib/t.mjs';
import { presolve, postsolve } from '../../src/engine/solvers/lp/presolve.js';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';
import { solveByVertices } from '../reference/vertex.mjs';

const INF = Infinity;
const row = (a, op, b) => ({ a, op, b });
const lp = (n, rows, c, lo = Array(n).fill(0), hi = Array(n).fill(INF)) => ({ n, rows, lo, hi, c });
const kinds = pre => pre.stack.map(s => s.kind + ':' + s.row ?? s.col);
const summary = pre => pre.stack.map(s => (s.kind === 'fixed' ? 'fixed:col' + s.col : s.kind + ':row' + s.row));
const TOL = 1e-7;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dot = (a, x) => a.reduce((s, v, j) => s + v * x[j], 0);

function kkt(p, r) {
  const bad = [];
  p.rows.forEach((k, i) => {
    const v = dot(k.a, r.x);
    if (k.op === '<=' && v > k.b + TOL * (1 + Math.abs(k.b))) bad.push('row ' + i + ' above');
    if (k.op === '>=' && v < k.b - TOL * (1 + Math.abs(k.b))) bad.push('row ' + i + ' below');
    if (k.op === '=' && Math.abs(v - k.b) > TOL * (1 + Math.abs(k.b))) bad.push('row ' + i + ' off');
  });
  for (let j = 0; j < p.n; j++) {
    if (r.x[j] < p.lo[j] - TOL * (1 + Math.abs(p.lo[j])) || r.x[j] > p.hi[j] + TOL * (1 + Math.abs(p.hi[j]))) bad.push('bound ' + j);
    const d = p.c[j] - p.rows.reduce((s, k, i) => s + r.y[i] * k.a[j], 0);
    if (Math.abs(d - r.d[j]) > TOL * (1 + Math.abs(d))) bad.push('reduced cost ' + j);
    const atLo = Number.isFinite(p.lo[j]) && Math.abs(r.x[j] - p.lo[j]) <= TOL * (1 + Math.abs(p.lo[j]));
    const atHi = Number.isFinite(p.hi[j]) && Math.abs(r.x[j] - p.hi[j]) <= TOL * (1 + Math.abs(p.hi[j]));
    if (atLo && atHi) continue;
    if (atLo ? d < -TOL * 10 : atHi ? d > TOL * 10 : Math.abs(d) > TOL * 10) bad.push('dual sign ' + j + ' d=' + d);
  }
  p.rows.forEach((k, i) => {
    const gap = k.b - dot(k.a, r.x);
    const tight = Math.abs(gap) <= TOL * (1 + Math.abs(k.b));
    if (k.op === '=') return;
    if (!tight && Math.abs(r.y[i]) > TOL * 10) bad.push('slack row ' + i + ' has price ' + r.y[i]);
    if (tight && (k.op === '<=' ? r.y[i] > TOL * 10 : r.y[i] < -TOL * 10)) bad.push('sign of price ' + i);
  });
  return bad;
}

const solveReduced = pre => solveLP({ ...pre.reduced, core: 'revised' });
const roundTrip = p => {
  const pre = presolve(p);
  eq(pre.status, 'reduced');
  const sol = solveReduced(pre);
  eq(sol.status, 'optimal');
  return { pre, post: postsolve(pre, sol) };
};

test('presolve: a problem with nothing to reduce is returned as it is', () => {
  const p = lp(2, [row([1, 2], '<=', 10), row([3, -1], '>=', 1)], [-1, -1], [0, 0], [5, 5]);
  const pre = presolve(p);
  eq(pre.status, 'reduced');
  eq(pre.stack, []);
  eq(pre.keptRows, [0, 1]);
  eq(pre.keptCols, [0, 1]);
  eq(pre.reduced, { n: 2, rows: p.rows, lo: [0, 0], hi: [5, 5], c: [-1, -1] });
});

test('presolve: a singleton row becomes a bound and disappears, in each direction', () => {
  const cases = [
    [row([2, 0], '<=', 6), [0, 0], [3, INF]],
    [row([-2, 0], '<=', -6), [3, 0], [INF, INF]],
    [row([2, 0], '>=', 6), [3, 0], [INF, INF]],
    [row([-2, 0], '>=', -6), [0, 0], [3, INF]]
  ];
  for (const [r, lo, hi] of cases) {
    const pre = presolve(lp(2, [r, row([1, 1], '<=', 100), row([1, 2], '>=', 50)], [1, 1]));
    eq(pre.reduced.lo, lo);
    eq(pre.reduced.hi, hi);
    eq(pre.keptRows, [1, 2]);
    eq(summary(pre), ['singleton:row0']);
  }
});

test('presolve: a singleton equality fixes its variable, which is then substituted out of the other rows', () => {
  const p = lp(3, [row([0, 2, 0], '=', 8), row([1, 1, 1], '<=', 10), row([1, -1, 2], '>=', -3), row([1, 1, 0], '<=', 50)], [1, 1, 1]);
  const pre = presolve(p);
  eq(pre.keptCols, [0, 2]);
  eq(pre.reduced.rows.map(r => [r.a, r.op, r.b]), [[[1, 1], '<=', 6], [[1, 2], '>=', 1]]);
  eq(summary(pre).includes('fixed:col1'), true);
});

test('presolve: empty rows are dropped when they hold and refuse the problem when they do not', () => {
  const holds = presolve(lp(2, [row([0, 0], '<=', 1), row([0, 0], '>=', -1), row([0, 0], '=', 0), row([1, 1], '<=', 9), row([1, -1], '<=', 9)], [1, 1]));
  eq(holds.keptRows, [3, 4]);
  eq(summary(holds).slice(0, 3), ['empty:row0', 'empty:row1', 'empty:row2']);
  for (const bad of [row([0, 0], '<=', -1), row([0, 0], '>=', 1), row([0, 0], '=', 1)]) {
    const r = presolve(lp(2, [bad, row([1, 1], '<=', 9)], [1, 1]));
    eq([r.status, r.reason], ['infeasible', { row: 0, why: 'empty' }]);
  }
});

test('presolve: rows that cannot bind given the bounds are dropped, rows that cannot hold refuse the problem', () => {
  const lo = [0, 0];
  const hi = [3, 4];
  const redundant = presolve(lp(2, [row([1, 1], '<=', 7), row([1, 1], '>=', 0), row([1, -1], '<=', 2)], [1, 1], lo, hi));
  eq(redundant.keptRows, [2]);
  eq(summary(redundant), ['redundant:row0', 'redundant:row1']);
  const exact = presolve(lp(2, [row([1, 1], '<=', 7 - 1e-6)], [1, 1], lo, hi));
  eq(exact.keptRows, [0]);
  eq(presolve(lp(2, [row([1, 1], '>=', 8)], [1, 1], lo, hi)).reason, { row: 0, why: 'activity' });
  eq(presolve(lp(2, [row([1, 1], '<=', -1)], [1, 1], lo, hi)).reason, { row: 0, why: 'activity' });
  eq(presolve(lp(2, [row([1, 1], '=', 8)], [1, 1], lo, hi)).reason, { row: 0, why: 'activity' });
  eq(presolve(lp(2, [row([1, 1], '=', -1)], [1, 1], lo, hi)).reason, { row: 0, why: 'activity' });
  const unknown = presolve(lp(2, [row([1, 1], '<=', 7), row([1, -1], '<=', 1)], [1, 1], [0, 0], [3, INF]));
  eq(unknown.keptRows, [0, 1]);
  const mixed = presolve(lp(2, [row([1, -1], '<=', 100)], [1, 1], [-INF, 0], [INF, INF]));
  eq(mixed.keptRows, [0]);
});

test('presolve: the tolerance is an option, and values within it are treated as equal', () => {
  const p = lp(2, [row([1, 1], '<=', 10), row([1, -1], '<=', 3)], [1, 1], [0, 0], [5e-4, 5]);
  eq(presolve(p).keptCols, [0, 1]);
  eq(presolve(p, { tol: 1e-3 }).keptCols, [1]);
  const crossing = lp(2, [row([1, 0], '>=', 3 + 1e-12), row([1, 0], '<=', 3), row([1, 1], '<=', 10), row([1, -1], '<=', 3)], [1, 1]);
  const pre = presolve(crossing);
  eq(pre.status, 'reduced');
  eq(pre.keptCols, [1]);
  eq(summary(pre).includes('fixed:col0'), true);
  eq(presolve(lp(1, [row([1], '>=', 3.001), row([1], '<=', 3)], [1])).status, 'infeasible');
});

test('presolve: empty rows and activity limits are judged with a relative tolerance', () => {
  for (const r of [row([0, 0], '<=', -1e-12), row([0, 0], '>=', 1e-12), row([0, 0], '=', 1e-12), row([0, 0], '=', -1e-12)]) eq(presolve(lp(2, [r, row([1, 1], '<=', 9), row([1, -1], '<=', 9)], [1, 1])).status, 'reduced');
  const above = lp(2, [row([1, 1], '<=', 1)], [1, 1], [0.5 + 1e-12, 0.5], [3, 3]);
  eq(presolve(above).status, 'reduced');
  const below = lp(2, [row([1, 1], '>=', 6)], [1, 1], [0, 0], [3 - 1e-12, 3]);
  eq(presolve(below).status, 'reduced');
});

test('presolve: a bound found late can make an earlier row redundant, which takes another pass', () => {
  const p = lp(2, [row([1, 1], '<=', 100), row([1, 0], '<=', 3), row([0, 1], '<=', 4)], [1, 1]);
  const pre = presolve(p);
  eq(pre.keptRows, []);
  eq(summary(pre), ['singleton:row1', 'singleton:row2', 'redundant:row0']);
});

test('presolve: crossed bounds from singleton rows refuse the problem and name the row and variable', () => {
  const r = presolve(lp(1, [row([1], '>=', 5), row([1], '<=', 3), row([1], '<=', 100)], [1]));
  eq([r.status, r.reason], ['infeasible', { row: 1, why: 'bound', col: 0 }]);
  const touching = presolve(lp(2, [row([1, 0], '>=', 3), row([1, 0], '<=', 3), row([1, 1], '<=', 10), row([1, -1], '<=', 10)], [1, 1]));
  eq(touching.status, 'reduced');
  eq(touching.keptCols, [1]);
});

test('presolve: parallel rows keep only the tighter one, whatever their scale or direction of writing', () => {
  const p = lp(2, [row([1, 2], '<=', 10), row([2, 4], '<=', 14), row([-1, -2], '>=', -9), row([3, 6], '<=', 40), row([1, 2], '>=', 1), row([-2, -4], '<=', -4)], [1, 1]);
  const pre = presolve(p);
  eq(pre.keptRows, [1, 5]);
  eq(summary(pre), ['duplicate:row0', 'duplicate:row2', 'duplicate:row3', 'duplicate:row4']);
  eq(pre.stack.map(s => s.keeper), [1, 1, 1, 5]);
  const sameValue = presolve(lp(2, [row([1, 2], '<=', 7), row([2, 4], '<=', 14), row([1, 1], '<=', 100)], [1, 1]));
  eq(sameValue.keptRows, [0, 2]);
  const ge = presolve(lp(2, [row([1, 2], '>=', 1), row([1, 2], '>=', 3), row([1, 2], '>=', 2), row([1, 1], '<=', 100)], [1, 1]));
  eq(ge.keptRows, [1, 3]);
});

test('presolve: an equality row beats parallel inequalities that it satisfies and refuses ones it does not', () => {
  const ok1 = presolve(lp(2, [row([1, 2], '=', 5), row([2, 4], '<=', 12), row([1, 2], '>=', 4), row([1, -1], '<=', 100)], [1, 1]));
  eq(ok1.keptRows, [0, 3]);
  const bad = presolve(lp(2, [row([1, 2], '=', 5), row([2, 4], '<=', 8), row([1, -1], '<=', 100)], [1, 1]));
  eq([bad.status, bad.reason], ['infeasible', { row: 1, why: 'duplicate' }]);
  const tight = presolve(lp(2, [row([1, 2], '=', 5), row([2, 4], '<=', 10 - 1e-12), row([1, 2], '>=', 5 + 1e-12), row([1, -1], '<=', 100)], [1, 1]));
  eq(tight.status, 'reduced');
  eq(tight.stack.map(s => [s.kind, s.row, s.keeper]), [['duplicate', 1, 0], ['duplicate', 2, 0]]);
  const two = presolve(lp(2, [row([1, 2], '=', 5), row([2, 4], '=', 11), row([1, -1], '<=', 100)], [1, 1]));
  eq([two.status, two.reason], ['infeasible', { row: 1, why: 'duplicate' }]);
  const same = presolve(lp(2, [row([1, 2], '=', 5), row([2, 4], '=', 10), row([1, -1], '<=', 100)], [1, 1]));
  eq(same.keptRows, [0, 2]);
});

test('presolve: removals cascade until nothing is left to remove', () => {
  const p = lp(3, [row([1, 0, 0], '=', 2), row([1, 1, 0], '=', 5), row([0, 1, 1], '<=', 9), row([0, 0, 1], '>=', 1)], [1, 1, 1]);
  const pre = presolve(p);
  eq(pre.keptRows, []);
  eq(pre.keptCols, [2]);
  eq([pre.reduced.lo, pre.reduced.hi], [[1], [6]]);
  const sol = solveLP(pre.reduced);
  eq(sol.status, 'optimal');
  eq(Array.from(postsolve(pre, sol).x), [2, 3, 1]);
  const all = presolve(lp(2, [row([1, 0], '=', 2), row([1, 1], '=', 5)], [1, 1]));
  eq([all.reduced.n, all.reduced.rows], [0, []]);
  eq(Array.from(postsolve(all, { x: [] }).x), [2, 3]);
});

test('postsolve: values, prices and reduced costs of the original lines are restored and satisfy the KKT conditions', () => {
  const p = lp(3, [row([1, 0, 0], '<=', 4), row([1, 1, 0], '<=', 6), row([2, 2, 0], '<=', 12), row([0, 0, 1], '=', 2), row([1, 2, 3], '>=', 1)], [-1, -2, 1]);
  const { pre, post } = roundTrip(p);
  eq(pre.keptRows, [1]);
  eq(Array.from(post.x), [0, 6, 2]);
  near(post.f, -10, 1e-12);
  eq(Array.from(post.y), [0, -2, 0, 1, 0]);
  eq(Array.from(post.d), [1, 0, 0]);
  eq(kkt(p, post), []);
});

test('postsolve: a singleton row that binds gets the price of its variable, with the right sign', () => {
  const p = lp(2, [row([2, 0], '<=', 6), row([1, 1], '<=', 100), row([1, -1], '<=', 100)], [-1, 0]);
  const { post } = roundTrip(p);
  eq(Array.from(post.x).map(v => Math.round(v * 1e9) / 1e9), [3, 0]);
  near(post.y[0], -0.5, 1e-12);
  eq(post.y[1], 0);
  eq(kkt(p, post), []);
  const ge = lp(2, [row([-2, 0], '<=', -6), row([1, 1], '<=', 100), row([1, -1], '<=', 100)], [1, 0]);
  const g = roundTrip(ge).post;
  near(g.y[0], -0.5, 1e-12);
  eq(kkt(ge, g), []);
  const equality = lp(2, [row([4, 0], '=', 8), row([1, 1], '<=', 100), row([1, -1], '<=', 100)], [3, 0]);
  const e = roundTrip(equality).post;
  near(e.y[0], 0.75, 1e-12);
  eq(kkt(equality, e), []);
});

test('postsolve: when a bound of the variable itself is tighter than the singleton row, the row has no price', () => {
  const p = lp(2, [row([1, 0], '<=', 10), row([1, 1], '<=', 100), row([1, -1], '<=', 100)], [-1, 0], [0, 0], [4, INF]);
  const { post } = roundTrip(p);
  eq(post.y[0], 0);
  near(post.d[0], -1, 1e-12);
  eq(kkt(p, post), []);
});

test('postsolve: without prices from the reduced problem only the values come back', () => {
  const p = lp(3, [row([1, 0, 0], '<=', 4), row([1, 1, 0], '<=', 6), row([0, 0, 1], '=', 2)], [-1, -2, 1]);
  const pre = presolve(p);
  const r = solveLP({ ...pre.reduced, core: 'tableau' });
  const post = postsolve(pre, r);
  eq([post.y, post.d], [null, null]);
  eq(Array.from(post.x), [0, 6, 2]);
});

test('solveLP with presolve: same statuses and values on both cores, prices only where the core has them', () => {
  const p = lp(3, [row([1, 0, 0], '<=', 4), row([1, 1, 0], '<=', 6), row([2, 2, 0], '<=', 12), row([0, 0, 1], '=', 2), row([1, 2, 3], '>=', 1)], [-1, -2, 1]);
  const a = solveLP({ ...p, core: 'revised', presolve: true });
  const b = solveLP({ ...p, core: 'tableau', presolve: true });
  eq([a.status, b.status], ['optimal', 'optimal']);
  near(a.f, -10, 1e-12);
  near(b.f, -10, 1e-12);
  eq([a.basis, b.y], [null, null]);
  eq(kkt(p, a), []);
  eq(solveLP({ ...lp(1, [row([1], '>=', 5), row([1], '<=', 3)], [1]), presolve: true }).status, 'infeasible');
  const unb = solveLP({ ...lp(3, [row([1, -1, 0], '<=', 3), row([0, 0, 1], '=', 2)], [-1, 0, 1]), core: 'revised', presolve: true });
  eq(unb.status, 'unbounded');
  eq(Array.from(unb.ray).length, 3);
  eq(unb.ray[2], 0);
  eq(solveLP({ ...lp(2, [row([1, -1], '<=', 3)], [-1, 0]), core: 'tableau', presolve: true }).status, 'unbounded');
  eq(solveLP({ n: 0, rows: [], lo: [], hi: [], c: [], presolve: true }).status, 'optimal');
});

function structured(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(2, 4);
  const x0 = Array.from({ length: n }, () => int(-2, 4));
  const gap = (op, spare) => (op === '<=' ? spare : op === '>=' ? -spare : 0);
  const make = (a, op = ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1], spare = int(0, 3)) => row(a, op, dot(a, x0) + gap(op, spare));
  const rows = [];
  for (let i = int(1, 3); i > 0; i--) rows.push(make(Array.from({ length: n }, () => (r() < 0.3 ? 0 : int(-4, 5)))));
  for (let k = int(1, 4); k > 0; k--) {
    const kind = int(0, 4);
    const j = int(0, n - 1);
    if (kind === 0) rows.push(make(Array.from({ length: n }, (_, t) => (t === j ? int(1, 4) * (r() < 0.5 ? -1 : 1) : 0))));
    else if (kind === 1) rows.push(make(Array(n).fill(0), ['<=', '>='][int(0, 1)], int(0, 2)));
    else if (kind === 2) {
      const src = rows[int(0, rows.length - 1)];
      const s = int(1, 3) * (r() < 0.5 ? -1 : 1);
      const op = s < 0 ? { '<=': '>=', '>=': '<=', '=': '=' }[src.op] : src.op;
      rows.push(row(src.a.map(v => v * s), op, dot(src.a, x0) * s + gap(op, int(0, 3))));
    } else if (kind === 3) rows.push(make(Array.from({ length: n }, () => int(-1, 1)), '<=', int(8, 20)));
    else rows.push(make(Array.from({ length: n }, (_, t) => (t === j ? 1 : 0)), '='));
  }
  if (r() < 0.12) rows.push(row(rows[0].a.slice(), rows[0].op, rows[0].b + 25 * (rows[0].op === '<=' ? -1 : 1)));
  const lo = x0.map(v => (r() < 0.8 ? v - int(0, 3) : -INF));
  const hi = x0.map((v, j) => (r() < 0.8 ? v + int(0, 3) : INF));
  return { n, rows, lo, hi, c: Array.from({ length: n }, () => int(-6, 6)) };
}

test('presolve then solve then postsolve: 400 structured random LPs give the same status and value as the direct solve and exact vertex enumeration, with valid prices', () => {
  const r = rng(11235);
  const seen = { optimal: 0, infeasible: 0, unbounded: 0 };
  let reducedSome = 0;
  let priced = 0;
  for (let i = 0; i < 400; i++) {
    const p = structured(r);
    const ref = solveByVertices(p);
    const pre = presolve(p);
    if (pre.status === 'infeasible') {
      eq(ref.status, 'infeasible', 'case ' + i + ' presolve refused a problem the reference solves');
      seen.infeasible++;
      continue;
    }
    if (pre.stack.length) reducedSome++;
    const viaPre = solveLP({ ...p, core: 'revised', presolve: true });
    eq(viaPre.status, ref.status, 'case ' + i);
    seen[ref.status]++;
    if (ref.status !== 'optimal') continue;
    const [num, den] = ref.value.split('/');
    near(viaPre.f, Number(num) / Number(den ?? 1), 1e-9 * Math.max(1, Math.abs(viaPre.f)), 'case ' + i);
    eq(kkt(p, viaPre), [], 'case ' + i);
    priced++;
  }
  ok(reducedSome > 250 && priced > 200 && seen.infeasible > 10 && seen.unbounded > 10, JSON.stringify({ reducedSome, priced, seen }));
});
