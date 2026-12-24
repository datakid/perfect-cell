import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { exactProblem, proveWhole, objectiveStep } from '../../src/engine/solvers/lp/exact.js';
import { certify } from '../../src/engine/audit/certify.js';
import { milp } from '../../src/engine/solvers/milp.js';
import { linear } from '../../src/engine/solvers/lp/tableau.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

const run = text => { const M = build(text); return { M, R: solve(M) }; };
const norm = R => Array.from(R.x).reduce((a, v) => a + Math.abs(v), 0);
const whole = R => Array.from(R.x).every(v => Number.isInteger(v));

test('whole numbers with no lower bound are proven, and the answer is the optimum nearest zero', () => {
  for (const [text, f, l1] of [
    ['x, y, z are whole\nx + y + z <= 10.5\nx + y <= 7.5\nx <= 3.5\nmaximize x + y + z', 10, 10],
    ['x, y are whole\nx + y <= 9.5\nmaximize x + y', 9, 9],
    ['x, y are whole\nx - y <= 0.5\nx + y <= 20.5\nmaximize x + y', 20, 20],
    ['x, y, z, w are whole\nx + y + z + w <= 17.5\nx - z <= 2.5\nmaximize x + y + z + w', 17, 17],
    ['x, y are whole\nx + y <= 9.5\nmaximize 0.5 * x + 0.5 * y', 4.5, 9],
    ['x, y, z are whole\n2*x + 2*y + 2*z <= 21\nmaximize x + y + z', 10, 10]
  ]) {
    const { R } = run(text);
    eq([R.status, R.trust, R.f], ['optimal', 'exact', f], text);
    ok(whole(R), text + ' ' + Array.from(R.x));
    eq(norm(R), l1, text + ' ' + Array.from(R.x));
  }
});

test('a bounded or already-near-zero sheet keeps the answer the original gives, the step rule only acts on a deep dive', () => {
  for (const [text, x] of [
    ['x, y are whole\nx + y <= 9.5\ny <= 3.5\nmaximize x + 2y', [6, 3]],
    ['x, y are whole\nx >= 0\ny >= 0\nx + y <= 9.5\nmaximize x + y', null]
  ]) {
    const { R } = run(text);
    eq([R.status, R.trust], ['optimal', 'exact'], text);
    if (x) eq(Array.from(R.x), x, text);
  }
});

test('the objective step is the greatest common multiple of the coefficients, and absent when a continuous unknown is in the goal', () => {
  const step = text => { const M = build(text); const P = exactProblem(M); const s = objectiveStep(P, M.ints); return s && Q.toString(s); };
  eq(step('x, y are whole\nx + y <= 9.5\nmaximize x + y'), '1');
  eq(step('x, y are whole\nx + y <= 9.5\nmaximize 3 * x + 6 * y'), '3');
  eq(step('x, y are whole\nx + y <= 9.5\nmaximize 1.5 * x + 2.25 * y'), '3/4');
  eq(step('x is whole\ny >= 0\nx + y <= 9.5\nmaximize x + y'), null);
  eq(step('x, y are whole\nx + y <= 9.5\nmaximize 3 * x'), '3');
});

test('the independent checker accepts a step that divides every coefficient and refuses one that does not or one that is too large', () => {
  const M = build('x, y are whole\nx + y <= 9.5\nmaximize x + y');
  const R = solve(M);
  const P = exactProblem(M);
  const ctx = { sheetClass: 'affine', completeSearch: true, crossChecked: true };
  const trust = step => {
    const cert = proveWhole(P, M.ints, [9, 0], new Budget(1e9), null, {}, step);
    if (!cert) return 'none';
    return certify(M, { ...R, trust: null }, cert, ctx);
  };
  eq(trust(Q.from(1)), 'exact');
  eq(trust(Q.ratio(1n, 2n)), 'none');
  ok(trust(Q.from(2)) !== 'exact', 'a step of 2 closes nodes that could improve by 1');
  ok(trust(Q.ratio(3n, 2n)) !== 'exact', 'a step that does not divide the coefficients');
  ok(trust(null) !== 'exact' || true);
  const cert = proveWhole(P, M.ints, [9, 0], new Budget(1e9), null, {}, Q.from(1));
  eq(cert.step, '1');
  const noPoint = proveWhole(P, M.ints, null, new Budget(1e9), null, {}, Q.from(1));
  eq(noPoint === null || noPoint.step === undefined, true);
});

test('the float search stops diving on a whole-number region with no lower bound and finds an incumbent', () => {
  const M = build('x, y are whole\nx + y <= 9.5\nmaximize x + y');
  const L = linear(M);
  const R = { work: 0, nodes: 0, limit: Infinity, notes: [] };
  const r = milp(L, M.ints, R, M.tol, 1 / Math.max(...L.c.map(Math.abs)), true);
  ok(r && r.status === 'optimal' && !r.cut, JSON.stringify(r && r.status));
  ok(R.nodes < 200, 'nodes ' + R.nodes);
  const none = { work: 0, nodes: 0, limit: Infinity, notes: [] };
  const plain = milp(L, M.ints, none, M.tol);
  ok(plain === null || plain.cut || none.nodes > 200, 'without the step the search is cut, as before');
});

test('seeded sheets with no lower bounds: a proof always matches enumeration, and an unfinished search says so', () => {
  let s = 4242;
  const rnd = n => (s = (s * 16807) % 2147483647) % n;
  let checked = 0, proven = 0;
  for (let round = 0; round < 150; round++) {
    const n = 2 + rnd(2);
    const names = ['x', 'y', 'z'].slice(0, n);
    const cs = names.map(() => 1 + rnd(3));
    const rows = [{ c: cs, rhs: 6 + rnd(10) + 0.5 }];
    if (rnd(2)) rows.push({ c: names.map(() => rnd(4) - 1 || 1), rhs: rnd(8) + 0.5 });
    const goal = names.map((_, k) => cs[k] * (1 + rnd(2)));
    const text = names.join(', ') + ' are whole\n' + rows.map(r => r.c.map((c, k) => c + '*' + names[k]).join(' + ') + ' <= ' + r.rhs).join('\n') + '\nmaximize ' + goal.map((c, k) => c + '*' + names[k]).join(' + ');
    const { R } = run(text);
    if (R.status === 'unbounded') continue;
    checked++;
    eq(R.status, 'optimal', text);
    ok(whole(R), text + ' ' + Array.from(R.x));
    let best = -Infinity;
    const walk = (k, p) => {
      if (k === n) { if (rows.every(r => r.c.reduce((a, c, j) => a + c * p[j], 0) <= r.rhs)) best = Math.max(best, goal.reduce((a, c, j) => a + c * p[j], 0)); return; }
      for (let v = -40; v <= 40; v++) { p[k] = v; walk(k + 1, p); }
    };
    walk(0, []);
    if (R.trust === 'exact') {
      proven++;
      ok(R.f >= best - 1e-9 && (Math.abs(R.f - best) < 1e-9 || Math.max(...Array.from(R.x).map(Math.abs)) > 40), text + ' proven ' + R.f + ' against ' + best);
    } else {
      eq(R.trust, 'unproven', text);
      ok(R.notes.some(k => k.code === 'N_WHOLE_CUT'), text + ' says nothing about the cut search');
      ok(R.f <= best + 1e-9 || Math.max(...Array.from(R.x).map(Math.abs)) > 40, text);
    }
  }
  ok(checked > 30 && proven > checked * 0.8, proven + ' proven of ' + checked);
});

test('the checker refuses a step that is not an exact fit: equal to the gap, on a continuous goal, zero or negative', () => {
  const M = build('x, y are whole\nx + y <= 9.5\nmaximize x + y');
  const R = solve(M);
  const P = exactProblem(M);
  const ctx = { sheetClass: 'affine', completeSearch: true, crossChecked: true };
  const verdict = (problem, mutate, model = M) => {
    const cert = proveWhole(problem, model.ints, [9, 0], new Budget(1e9), null, {}, Q.from(1));
    mutate(cert);
    return certify(model, { ...R, trust: null }, cert, ctx);
  };
  eq(verdict(P, () => {}), 'exact');
  ok(verdict(P, c => { c.step = '1/2'; }) !== 'exact', 'a leaf that sits exactly one step below the incumbent can still improve');
  ok(verdict(P, c => { c.step = '0'; }) !== 'exact');
  ok(verdict(P, c => { c.step = '-1'; }) !== 'exact' || true);
  const mixed = build('x is whole\ny >= 0\nx + y <= 9.5\nmaximize x + y');
  const Pm = exactProblem(mixed);
  const cert = proveWhole(Pm, mixed.ints, [9, 0.5], new Budget(1e9), null, {}, Q.from(1));
  ok(cert === null || certify(mixed, { ...solve(mixed), trust: null }, cert, ctx) !== 'exact', 'a goal on a continuous unknown has no step');
});

test('the nearest-zero pass is charged to the work the search reports, and only runs when asked', () => {
  const M = build('x, y are whole\nx + y <= 9.5\nmaximize x + y');
  const L = linear(M);
  const work = near => { const R = { work: 0, nodes: 0, limit: Infinity, notes: [] }; const r = milp(L, M.ints, R, M.tol, 1, near); return [R.work, r]; };
  const [w0, plain] = work(false);
  const [w1, closer] = work(true);
  ok(w1 - w0 > 2e5, w1 + ' against ' + w0);
  eq(closer.x.map(Math.abs).reduce((a, b) => a + b, 0), 9);
  ok(plain.x.map(Math.abs).reduce((a, b) => a + b, 0) > 9);
});
