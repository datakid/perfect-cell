import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { exactProblem } from '../../src/engine/solvers/lp/exact.js';
import { rhsRanging } from '../../src/engine/analysis/sensitivity.js';
import { Q } from '../../src/engine/num/rational.js';

const shown = text => {
  const p = exactProblem(build(text));
  return {
    rows: p.rows.map(r => [r.a.map(Q.toString), r.op, Q.toString(r.b)]),
    c: p.c.map(Q.toString)
  };
};

test('exactProblem: unknowns on both sides of a rule move to the left', () => {
  eq(shown('maximize x\n2 x + y <= x + 3 y + 4\nx >= 0'), {
    rows: [[['1', '-2'], '<=', '4'], [['1', '0'], '>=', '0']],
    c: ['-1', '0']
  });
});

test('exactProblem: a right side that holds only a constant leaves the left coefficients as they are', () => {
  eq(shown('minimize 3 x - y\nx + y / 2 >= 7 / 2\ny <= 10').rows, [[['1', '1/2'], '>=', '7/2'], [['0', '1'], '<=', '10']]);
});

test('exactProblem: a coefficient that cancels across the sides becomes zero', () => {
  eq(shown('maximize x + y\nx + y <= x + 5').rows[0], [['0', '1'], '<=', '5']);
});

test('exactQuadratic: unknowns on both sides and constant right sides read the same way', () => {
  const run = text => {
    const M = build(text);
    const r = solve(M);
    return [r.status, r.trust, M.names.map(nm => r.x[M.names.indexOf(nm)])];
  };
  eq(run('minimize x ^ 2 + y ^ 2\n2 x + y >= x + 3'), ['optimal', 'exact', [1.5, 1.5]]);
  eq(run('minimize x ^ 2 + y ^ 2\nx + y >= 3\nx <= 1'), ['optimal', 'exact', [1, 2]]);
  eq(run('minimize x ^ 2 + y ^ 2\nx + 2 y >= 2 x + y + 1\ny >= 0'), ['optimal', 'exact', [-0.5, 0.5]]);
});

test('rhsRanging: a basis whose columns are dependent gives no ranging', () => {
  const p = exactProblem(build('maximize x + y\nx + y <= 4\n2 x + 2 y <= 8\nx >= 0\ny >= 0'));
  const result = { status: 'optimal', x: [], y: [], f: null, basis: { head: [0, 0, 2, 3], atUpper: Array(6).fill(false) } };
  eq(rhsRanging(p, result, [Q.from(1), Q.from(0), Q.from(0), Q.from(0)]), null);
});

test('rhsRanging: a basis that names the same slack twice gives no ranging', () => {
  const p = exactProblem(build('maximize x + y\nx + y <= 4\n2 x + y <= 6\nx >= 0\ny >= 0'));
  const result = { status: 'optimal', x: [], y: [], f: null, basis: { head: [4, 4, 0, 1], atUpper: Array(6).fill(false) } };
  eq(rhsRanging(p, result, [Q.from(1), Q.from(0), Q.from(0), Q.from(0)]), null);
});
