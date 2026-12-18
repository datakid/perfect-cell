import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { linear } from '../../src/engine/solvers/lp/tableau.js';
import { exactProblem } from '../../src/engine/solvers/lp/exact.js';

function sheetText(n, m) {
  const names = Array.from({ length: n }, (_, j) => 'x' + (j + 1));
  const lines = ['maximize ' + names.join(' + ')];
  for (let i = 0; i < m; i++) lines.push(names.map((v, j) => ((i + j) % 7) + 1 + ' ' + v).join(' + ') + ' <= ' + (100 + i));
  return lines.join('\n');
}

test('linear: the sheet is evaluated once per probe point, not once per rule and probe point', () => {
  const n = 12;
  const M = build(sheetText(n, 40));
  const run = M.run;
  let calls = 0;
  M.run = x => {
    calls++;
    return run(x);
  };
  const L = linear(M);
  ok(L !== null);
  eq(L.A.length, 40);
  eq(calls, 2 * n + 1 + 3);
});

test('linear: the rows, right sides and goal are the coefficients of the sheet', () => {
  const M = build('maximize 3 x + 2 y\n1 x + 2 y <= 10\n4 x - 1 y >= -3');
  const L = linear(M);
  eq(L.ops.length, 2);
  eq(L.A[0].map(v => +(v * 2).toFixed(9)), [1, 2]);
  eq(+(L.b[0] * 2).toFixed(9), 10);
  eq(L.c.map(v => +(v * 3).toFixed(9)), [-3, -2]);
});

test('exactProblem: building the rows touches each coefficient a bounded number of times', () => {
  const n = 40;
  const M = build(sheetText(n, 40));
  const original = M.affineExact.bind(M);
  let gets = 0;
  M.affineExact = node => {
    const f = original(node);
    const coef = f.coef;
    return { ...f, coef: { get: j => (gets++, coef.get(j)), has: j => coef.has(j), size: coef.size } };
  };
  const p = exactProblem(M);
  ok(p !== null);
  eq(p.rows.length, 40);
  ok(gets <= 4 * (40 + 1) * n, 'coefficient reads ' + gets);
});
