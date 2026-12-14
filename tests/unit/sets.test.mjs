import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const run = text => {
  const M = build(text);
  return [solve(M), M];
};

test('a set limits an unknown to its values and hides the selectors', () => {
  const [R, M] = run('x in {1, 2, 5}\nx <= 4\nmaximize x');
  eq([R.status, R.x[0], M.vis], ['optimal', 2, 1]);
});

test('the best member of the set is chosen with a proof', () => {
  const [R] = run('size in {10, 20, 40}\ncost = 3 * size + 50\nsize >= 15\nminimize cost');
  eq([R.status, R.x[0], R.trust], ['optimal', 20, 'exact']);
});

test('negative and decimal members work', () => {
  const [R] = run('x in {-3, 0.5, 2}\nminimize x');
  eq([R.x[0]], [-3]);
  const [S] = run('y in {-3, 0.5, 2}\ny >= 0\nminimize y');
  eq(S.x[0], 0.5);
});

test('no member can satisfy the rules', () => {
  const [R] = run('x in {1, 2}\nx >= 3');
  eq(R.status, 'infeasible');
});

test('the set line reads as a declaration', () => {
  const M = build('x in {1, 2, 5}\nmaximize x');
  const v = lineViews(M, solve(M));
  eq(v[0].k, 'decl');
});

test('a malformed set is named', () => {
  eq(build('x in {1, a}').diagnostics.some(d => d.code === 'E_SET_VALUES'), true);
});
