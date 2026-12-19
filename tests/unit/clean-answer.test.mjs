import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { cleanAnswer } from '../../src/engine/solvers/clean-answer.js';

const at = (sheet, name) => { const M = build(sheet), r = solve(M); return r.E[M.names.indexOf(name)]; };
const meter = limit => ({ work: 0, limit, next: Infinity, beat() {}, notes: [] });

test('a goal minimum that is a clean number shows the clean number', () => {
  const r = solve(build('minimize (x-3)^4 + (y+1)^2'));
  eq([r.x[0], r.x[1]], [3, -1]);
  const h = solve(build('maximize 10 - (x - 7.5)^4'));
  eq(h.x[0], 7.5);
});

test('an unknown that the goal does not constrain moves to a clean value that keeps every rule', () => {
  const a = 'y <= min(x, 5000)\nx <= 100000\nmaximize y';
  eq([at(a, 'x'), at(a, 'y')], [5000, 5000]);
  const b = 'y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 0 and 6000';
  eq([at(b, 'x'), at(b, 'y')], [0, 10]);
  const c = 'maximize y\ny <= min(x, 40)\nx <= 1000';
  ok(at(c, 'x') >= 40, String(at(c, 'x')));
});

test('a real optimum that is not a short number is not rounded', () => {
  ok(Math.abs(at('minimize exp(x) - 2 * x', 'x') - Math.log(2)) < 1e-8, String(at('minimize exp(x) - 2 * x', 'x')));
  ok(Math.abs(at('minimize x^4 - 3 * x', 'x') - Math.cbrt(0.75)) < 1e-8, String(at('minimize x^4 - 3 * x', 'x')));
});

test('a goal that turns infinite at a clean value does not take it', () => {
  const r = solve(build('minimize ln(x)\nx between 0 and 5'));
  ok(Number.isFinite(r.f) && r.x[0] > 0, r.f + ' ' + r.x[0]);
});

test('a spent budget leaves the answer as it is', () => {
  const M = build('minimize (x-3)^4 + (y+1)^2');
  const x = [3.00024, -1.0001];
  eq(cleanAnswer(M, meter(-1), x), x);
  ok(cleanAnswer(M, meter(Infinity), x)[0] === 3);
});

test('the box route gives a clean value too', () => {
  eq(at('minimize (x - 3)^4\nx between 0 and 10', 'x'), 3);
});

test('a sheet with no answer keeps the point the search ended on', () => {
  const r = solve(build('x >= 1\nx <= 0.99999\nminimize (x - 3)^4'));
  eq(r.status, 'infeasible');
  ok(r.x[0] !== 1, String(r.x[0]));
});
