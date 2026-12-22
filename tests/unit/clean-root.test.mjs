import { test, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const shown = sheet => {
  const r = solve(build(sheet));
  return [r.x, ...r.alts.map(a => a.x)].map(x => x[0]);
};
const has = (list, v, tol = 1e-9) => list.some(x => Math.abs(x - v) <= tol);

test('tidying an answer never moves it to another root', () => {
  const a = shown('exp(x) - 1 = 2 * x\nx between -1 and 3');
  ok(has(a, 1.2564312086261697) && has(a, 0), a.join());
  const b = shown('sqrt(x) = x / 2\nx between 0 and 10');
  ok(has(b, 4) && has(b, 0), b.join());
});

test('a flat root is still tidied to its round value', () => {
  const r = shown('x^4 = 0\nx between -1 and 2');
  ok(r[0] === 0, r.join());
});
