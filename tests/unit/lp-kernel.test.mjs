import { test, eq, ok } from '../lib/t.mjs';
import { FAMILIES } from '../gen/lp.mjs';
import { sheetOf } from '../bench/sheets.mjs';
import { build } from '../../src/engine/model/build.js';
import { sparseForm, solveBoxed } from '../../src/engine/solvers/lp/boxed.js';
import { solveKernel } from '../../src/engine/solvers/lp/kernel.js';

const formOf = problem => sparseForm(build(sheetOf(problem)));
const close = (a, b) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a));

function worstMiss(form, x) {
  let worst = 0;
  for (const r of form.rows) {
    const d = r.idx.reduce((s, j, t) => s + r.val[t] * x[j], 0) - r.b;
    worst = Math.max(worst, r.op === '=' ? Math.abs(d) : r.op === '<' ? d : -d);
  }
  return worst;
}

test('kernel: same status and goal as the dense solver on every family, at a point that fits every rule', () => {
  for (let seed = 1; seed <= 10; seed++) {
    for (const [family, args] of [['cover', [seed, 40, 120, 4]], ['randomSparse', [seed, 40, 160, 6]], ['blend', [seed, 20, 30]], ['degenerate', [seed, 20, 40]], ['transport', [seed, 6, 8]], ['planning', [seed, 8, 3]]]) {
      const form = formOf(FAMILIES[family](...args));
      const a = solveBoxed(form);
      const b = solveKernel(form);
      eq(b.status, a.status, family + ' ' + seed);
      ok(close(a.f, b.f), family + ' ' + seed + ' goal ' + b.f + ' against ' + a.f);
      ok(worstMiss(form, b.x) <= 1e-6, family + ' ' + seed + ' misses a rule');
    }
  }
});

test('kernel: an added opposite rule gives the same verdict as the dense solver, and both verdicts occur', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const p = FAMILIES.randomSparse(seed, 30, 90, 5);
    const r = p.rows[seed % p.rows.length];
    const over = r.op === '>=';
    p.rows.push({ a: r.a.slice(), op: over ? '<=' : '>=', b: r.b + (over ? -1 : 1) * (seed % 3 ? 3 : 0) });
    const form = formOf(p);
    const a = solveBoxed(form);
    const b = solveKernel(form);
    eq(b.status, a.status, 'seed ' + seed);
    if (a.status === 'optimal') ok(close(a.f, b.f), 'seed ' + seed);
    seen.add(a.status);
  }
  eq([...seen].sort(), ['infeasible', 'optimal']);
});

test('kernel: at 500 unknowns and 2000 rules the answer is the one of the dense solver and repeats exactly', () => {
  for (const [family, per] of [['cover', 4], ['randomSparse', 6]]) {
    const form = formOf(FAMILIES[family](1, 500, 2000, per));
    const a = solveBoxed(form);
    const b = solveKernel(form);
    eq(b.status, 'optimal');
    ok(close(a.f, b.f), family + ' goal ' + b.f + ' against ' + a.f);
    ok(worstMiss(form, b.x) <= 1e-6, family);
    eq(solveKernel(form).x, b.x);
  }
});
