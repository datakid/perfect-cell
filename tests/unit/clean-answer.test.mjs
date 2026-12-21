import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { cleanPoint } from '../../src/engine/solvers/clean.js';

const answer = sheet => solve(build(sheet)).x;

test('a value that no rule or goal needs moves to zero, the start value or a short round number', () => {
  eq(answer('y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 0 and 6000'), [10, 0]);
  eq(answer('y <= min(x, 5000)\nmaximize y'), [5000, 5000]);
  const capped = answer('y <= min(x, 5000)\nx <= 100000\nmaximize y');
  eq(capped[0], 5000);
  ok(capped[1] === 5000 || capped[1] === 100000);
  eq(answer('minimize (x-3)^4 + (y+1)^2'), [3, -1]);
  eq(answer('minimize sqrt(x^2 + 1) + y^2'), [0, 0]);
  eq(answer('x*y = 6\nx + y = 5').slice().sort(), [2, 3]);
});

test('the cleanest value that keeps every rule and the goal is the one chosen, with as few digits as it needs', () => {
  eq(answer('y <= min(x, 4.75)\nx <= 4.8\nmaximize y'), [4.75, 4.8]);
  eq(cleanPoint(build('minimize (y-2)^2 + 0*x\nx >= 0.5'), [2, 0.73]), [2, 1.137]);
  eq(cleanPoint(build('x + y = 3'), [1.0000004, 1.9999996]), [1.0000004, 1.9999996]);
  eq(cleanPoint(build('minimize 0*x + (y-2)^2\nx >= 0.5\nx <= 0.9'), [0.7134, 2]), [0.7, 2]);
});

test('a smooth optimum is left where the solver found it', () => {
  const r = solve(build('minimize x^4 + x^2 - 3*x\nx between -2 and 2'));
  ok(Math.abs(r.x[0] - 0.7280821229551695) < 1e-8, String(r.x[0]));
  ok(Math.abs(solve(build('minimize 0 + (x-1.2345678)^4 + (y+2.5)^2')).x[0] - 1.2345678) < 2e-3);
});

test('a clean value is refused when it breaks a rule or makes the goal worse', () => {
  const M = build('maximize x\nx <= 4.7');
  eq(cleanPoint(M, [4.7]), [4.7]);
  const strict = build('maximize x\nx < 5');
  eq(cleanPoint(strict, [4.9999999999]).length, 1);
  ok(cleanPoint(strict, [4.9999999999])[0] < 5);
  const wall = build('minimize 0 + (x - 0.31)^2 + 0*y\nx >= 0.3\ny >= 0.2');
  const z = cleanPoint(wall, [0.31, 0.2000000001]);
  ok(z[0] >= 0.3 && z[1] >= 0.2, String(z));
  eq(cleanPoint(build('minimize x^2 + y^2\nx + y >= 3'), [1.5, 1.5]), [1.5, 1.5]);
  eq(cleanPoint(build('x + y = 3\nx - y = 1'), [2.0000000000004, 0.9999999999996]), [2, 1]);
  ok(cleanPoint(build('minimize (x - 0.30000007)^2'), [0.30000007])[0] === 0.30000007);
});

test('no answer is ever a negative zero', () => {
  for (const s of ['minimize sqrt(x^2 + 1) + y^2', 'minimize (x - 0)^2 + (y + 0)^4', 'minimize x^2 + y^2\nx >= -1']) ok(answer(s).every(v => !Object.is(v, -0)), s);
  ok(cleanPoint(build('minimize x^2'), [-1e-13]).every(v => !Object.is(v, -0)));
  eq(cleanPoint(build('minimize x^2'), [-0]), [0]);
});
