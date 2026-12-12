import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

test('a percentage in an affine form is divided by 100, never multiplied by 0.01', () => {
  const M = build('y <= (35 x) %\nmaximize y');
  eq([...M.affine(M.cons[0].ra).coef.values()], [0.35]);
});

test('the affine form wins when the legacy probe disagrees with it on a constant', () => {
  const M = build('y >= 0\nx + y <= 10\nmaximize x');
  const shifted = { ...M, affine: n => { const f = M.affine(n); return n === M.cons[1].la ? { ...f, c0: f.c0 + 1 } : f; } };
  eq(solve(M).E, [0, 10]);
  eq(solve(shifted).E, [0, 9]);
});
