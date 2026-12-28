import { test, eq, ok, near } from '../lib/t.mjs';
import { rng } from '../gen/lp.mjs';
import { simplex } from '../../src/engine/solvers/lp/tableau.js';
import { branchFrom } from '../../src/engine/solvers/lp/warm.js';
import { bestBound } from '../../src/engine/solvers/best-bound.js';

const TOP = 5;
const unit = (n, j) => Array.from({ length: n }, (_, k) => (k === j ? 1 : 0));

function problem(int) {
  const n = int(2, 4), A = [], ops = [], b = [];
  for (let i = int(1, 4); i > 0; i--) {
    A.push(Array.from({ length: n }, () => int(-6, 9)));
    ops.push(int(0, 1) ? '<' : '>');
    b.push(int(0, 25));
  }
  for (let j = 0; j < n; j++) {
    A.push(unit(n, j), unit(n, j));
    ops.push('>', '<');
    b.push(0, TOP);
  }
  return { A, ops, b, c: Array.from({ length: n }, () => int(-9, 9)) };
}

function brute({ A, ops, b, c }) {
  const x = c.map(() => 0);
  const dot = a => a.reduce((s, v, k) => s + v * x[k], 0);
  let best = Infinity;
  const go = j => {
    if (j === x.length) {
      if (A.every((a, i) => (ops[i] === '<' ? dot(a) <= b[i] : dot(a) >= b[i]))) best = Math.min(best, dot(c));
      return;
    }
    for (let v = 0; v <= TOP; v++) {
      x[j] = v;
      go(j + 1);
    }
  };
  go(0);
  return best;
}

test('a branch solved from its parent matches a fresh solve', () => {
  const r = rng(5), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let used = 0;
  for (let t = 0; t < 200; t++) {
    const L = problem(int), root = simplex(L.A, L.ops, L.b, L.c, 1e-7, { work: 0 }, true);
    if (!root || root.status !== 'optimal') continue;
    const j = root.x.findIndex(v => Math.abs(v - Math.round(v)) > 1e-6);
    if (j < 0) continue;
    for (const [op, v] of [['<', Math.floor(root.x[j])], ['>', Math.floor(root.x[j]) + 1]]) {
      const warm = branchFrom(root.state, j, op, v, L, { work: 0 });
      if (!warm) continue;
      used++;
      const cold = simplex(L.A.concat([unit(L.c.length, j)]), L.ops.concat(op), L.b.concat(v), L.c);
      eq(warm.status, cold.status);
      if (cold.status === 'optimal') near(warm.f, cold.f, 1e-7);
    }
  }
  ok(used > 50, 'only ' + used + ' warm branches');
});

test('best-bound search agrees with trying every whole number', () => {
  const r = rng(77), int = (a, b) => a + Math.floor(r() * (b - a + 1));
  for (let t = 0; t < 150; t++) {
    const L = problem(int), want = brute(L);
    const got = bestBound(L, L.c.map((_, j) => j), { work: 0, nodes: 0, limit: Infinity, stopped: null }, { feas: 1e-7, whole: 1e-6 });
    eq(got.status, want === Infinity ? 'infeasible' : 'optimal');
    if (want < Infinity) near(got.f, want, 1e-6);
  }
});
