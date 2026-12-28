import { test, eq, ok } from '../lib/t.mjs';
import { FAMILIES } from '../gen/lp.mjs';
import { sheetOf } from '../bench/sheets.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';
import { sparseForm, boxOf } from '../../src/engine/solvers/lp/boxed.js';
import { solveKernel } from '../../src/engine/solvers/lp/kernel.js';
import { solveInterior, INTERIOR_FROM, INTERIOR_TO } from '../../src/engine/solvers/lp/interior.js';
import { reserveDense, factorDense, solveDense } from '../../src/engine/solvers/lp/dense.js';

const formOf = problem => sparseForm(build(sheetOf(problem)));
const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
const LARGE = [['cover', 4], ['randomSparse', 6]];

test('interior: the goal of the simplex, at a point that fits every rule, twice the same', () => {
  for (const [family, per] of LARGE) for (let seed = 1; seed <= 3; seed++) {
    const form = formOf(FAMILIES[family](seed, 500, 2000, per));
    const box = boxOf(form);
    const r = solveInterior(form, box);
    const name = family + ' ' + seed;
    eq(r.status, 'optimal', name);
    ok(close(solveKernel(form, box).f, r.f), name + ' goal');
    for (const k of form.rows) {
      const d = k.idx.reduce((s, j, t) => s + k.val[t] * r.x[j], 0) - k.b;
      ok((k.op === '=' ? Math.abs(d) : k.op === '<' ? d : -d) <= 1e-8 * (1 + Math.abs(k.b)), name + ' misses a rule');
    }
    eq(solveInterior(form, box), r, name + ' repeats');
  }
});

test('interior: contradicting rules are handed back, never answered', () => {
  const p = FAMILIES.randomSparse(1, 500, 2000, 6);
  const rule = p.rows.find(r => r.op === '>=');
  p.rows.push({ a: rule.a.slice(), op: '<=', b: rule.b - 5 });
  const form = formOf(p);
  eq(solveInterior(form, boxOf(form)).status, 'limit');
  eq(solveKernel(form, boxOf(form)).status, 'infeasible');
});

test('interior: sizes outside the window are handed back at once', () => {
  for (const n of [INTERIOR_FROM - 1, INTERIOR_TO + 1]) {
    const form = formOf(FAMILIES.cover(1, n, 1000, 4));
    const r = solveInterior(form, boxOf(form));
    eq([r.status, r.iterations], ['limit', 0]);
  }
});

test('dense: the fast and the plain update give the same bits and solve the system', () => {
  for (const n of [1, 7, 8, 9, 16, 41]) {
    const run = simd => {
      const { cells, stride } = reserveDense(n, simd);
      for (let i = 0; i < n; i++) for (let j = i; j < n; j++) cells[i * stride + j] = i === j ? n + 1 : 1 / (1 + j - i);
      ok(factorDense(n), 'size ' + n);
      const b = Float64Array.from({ length: n }, (_, i) => i + 1);
      solveDense(n, b);
      return Array.from(b);
    };
    const x = run(true);
    eq(run(false), x, 'size ' + n);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += (i === j ? n + 1 : 1 / (1 + Math.abs(i - j))) * x[j];
      ok(Math.abs(s - i - 1) < 1e-9, 'row ' + i + ' of ' + n);
    }
  }
});

test('solve: a large sheet takes the interior path and is called verified, not exact', () => {
  const r = solve(build(sheetOf(FAMILIES.cover(1, 500, 2000, 4))));
  eq([r.status, r.trust, r.method], ['optimal', 'verified', 'interior point, vertex checked']);
});
