import { test, eq, ok, throws } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { classOf, worst, rank, CLASSES } from '../../src/engine/classify/classify.js';
import { affine } from '../../src/engine/eval/affine.js';
import { linear } from '../../src/engine/solvers/lp/tableau.js';

const sheet = text => build(text).classes.sheet;
const goal = text => build(text).classes.obj;

test('classes are ordered and worst takes the weaker of the operands', () => {
  eq(CLASSES, ['constant', 'affine', 'quadratic', 'polynomial', 'smooth', 'nonsmooth']);
  eq(worst('affine', 'smooth', 'quadratic'), 'smooth');
  eq(worst(), 'constant');
  ok(rank('nonsmooth') > rank('smooth'));
});

test('constants, unknowns and sums', () => {
  eq(sheet('x = 3'), 'constant');
  eq(sheet('2 + 3 * pi = y\ny = ?'), 'affine');
  eq(sheet('x + y <= 5'), 'affine');
  eq(sheet('x - 3y + 2 = 0'), 'affine');
  eq(sheet('-x + 4% * y >= 1'), 'affine');
  eq(sheet('a = 4\nb = a * 2\nb + x <= 9'), 'affine');
});

test('products, quotients and powers follow the contract', () => {
  eq(sheet('x * y <= 4'), 'quadratic');
  eq(sheet('x ^ 2 <= 4'), 'quadratic');
  eq(sheet('3 * x * 2 <= 4'), 'affine');
  eq(sheet('x * y * z <= 4'), 'polynomial');
  eq(sheet('x ^ 3 <= 4'), 'polynomial');
  eq(sheet('(x * y) ^ 2 <= 4'), 'polynomial');
  eq(sheet('x / 2 <= 4'), 'affine');
  eq(sheet('x / y <= 4'), 'smooth');
  eq(sheet('x / 0 <= 4'), 'smooth');
  eq(sheet('2 ^ x <= 4'), 'smooth');
  eq(sheet('x ^ 0.5 <= 4'), 'smooth');
  eq(sheet('x ^ -1 <= 4'), 'smooth');
  eq(sheet('x ^ y <= 4'), 'smooth');
  eq(sheet('x ^ 1 <= 4'), 'affine');
  eq(sheet('x ^ 0 <= 4'), 'constant');
  eq(sheet('2 ^ 3 ^ 2 <= x'), 'affine');
  eq(sheet('(1 + 0.05) ^ -12 * x <= 4'), 'affine');
});

test('functions are constant, smooth or nonsmooth by name', () => {
  eq(sheet('sqrt(16) + abs(-3) + max(1, 2) <= x'), 'affine');
  for (const f of ['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp']) eq(sheet(f + '(x) <= 1'), 'smooth', f);
  for (const f of ['abs', 'round', 'floor', 'ceil', 'sign']) eq(sheet(f + '(x) <= 1'), 'nonsmooth', f);
  eq(sheet('min(x, 5) <= 1'), 'nonsmooth');
  eq(sheet('max(x, y, 3) <= 1'), 'nonsmooth');
  eq(sheet('sqrt(abs(x)) <= 1'), 'nonsmooth');
  eq(sheet('abs(x * y) <= 1'), 'nonsmooth');
  eq(sheet('exp(x) * y <= 1'), 'smooth');
});

test('definitions are classified through the shared graph and nothing is simplified', () => {
  eq(sheet('a = x * y\nb = a * x\nb <= 3'), 'polynomial');
  eq(sheet('a = x * y\na <= 3'), 'quadratic');
  eq(sheet('x - x <= 3'), 'affine');
  eq(sheet('x * 0 <= 3'), 'affine');
  eq(sheet('x * x - x * x <= 3'), 'quadratic');
  eq(sheet('(x + 1) ^ 2 - x ^ 2 <= 3'), 'quadratic');
  eq(sheet('p = 5\nq = p ^ 2\nq <= x'), 'affine');
  eq(sheet('profit = (price - 4.5) * (1000 - 60 * price)\nmaximize profit'), 'quadratic');
});

test('the goal has its own class and the sheet takes the worst of goal and rules', () => {
  const m = build('maximize x\nx <= 5\ny * y <= 2');
  eq(m.classes, { cons: ['affine', 'quadratic'], obj: 'affine', sheet: 'quadratic' });
  eq(goal('maximize abs(x)\nx <= 5'), 'nonsmooth');
  eq(goal('x <= 5'), null);
  eq(sheet('maximize 3\nx <= 5'), 'affine');
});

test('G1: a kink beyond the old probe range is no longer taken for a straight line', () => {
  eq(sheet('y <= min(x, 5000)\nmaximize y'), 'nonsmooth');
  eq(sheet('y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 0 and 6000'), 'nonsmooth');
  const r = solve(build('y <= min(x, 5000)\nmaximize y'));
  ok(r.trust !== 'proven', 'trust is ' + r.trust);
  eq(r.status, 'optimal');
  ok(Math.abs(r.f + 5000) < 1e-3 || Math.abs(r.f - 5000) < 1e-3, 'value ' + r.f);
  eq(linear(build('y <= min(x, 5000)\nmaximize y')), null);
  const abs = solve(build('y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 0 and 6000'));
  ok(abs.trust !== 'proven');
});

test('affine forms give coefficients per unknown position and a constant', () => {
  const m = build('3x + 2y - 7 <= 4 + x');
  const c = m.cons[0];
  const L = m.affine(c.la), R = m.affine(c.ra);
  eq([...L.coef], [[0, 3], [1, 2]]);
  eq(L.c0, -7);
  eq([...R.coef], [[0, 1]]);
  eq(R.c0, 4);
  const d = build('a = 4\nb = a * 2\nb * x + 3 * (x - 1) / 2 + 10% * y = 1');
  const f = d.affine(d.cons[0].la);
  eq([...f.coef].map(([i, v]) => [d.names[d.unk[i]], v]).sort(), [['x', 8 + 1.5], ['y', 0.1]].sort());
  eq(f.c0, -1.5);
  throws(() => build('x * y <= 1').affine(build('x * y <= 1').cons[0].la), /non-affine/);
});

test('affine reads a constant subtree through its value and a defined name through its definition', () => {
  const m = build('k = sqrt(16) + 2\nk * x + abs(-3) = 1');
  const f = m.affine(m.cons[0].la);
  eq([...f.coef], [[0, 6]]);
  eq(f.c0, 3);
  const n = build('r = 6.5% / 12\n(1 - (1 + r) ^ -360) * x = 1');
  eq(n.classes.sheet, 'affine');
  eq(n.affine(n.cons[0].la).coef.get(0), 1 - Math.pow(1 + 6.5 / 100 / 12, -360));
});

test('linear takes rows from the probe where it agrees with the exact forms and from the exact forms otherwise', () => {
  const ok1 = linear(build('x + y = 10\nx - y = 2'));
  eq(ok1.A, [[1, 1], [1, -1]]);
  eq(ok1.b, [10, 2]);
  const degenerate = linear(build('price = price - pi\nprice = 3 squared\npi = e + .5 - 1e3'));
  ok(degenerate !== null);
  eq(degenerate.A, [[1], [0]]);
  ok(Math.abs(degenerate.b[1] - 996.781718171541) < 1e-9);
  eq(linear(build('x * y <= 4')), null);
  eq(linear(build('x / y <= 4')), null);
  eq(linear(build('x + 1 / 0 <= 4')), null);
});
