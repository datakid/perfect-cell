import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { convexOnEqualities } from '../../src/engine/classify/reduced.js';
import { exactQuadratic } from '../../src/engine/solvers/lp/exact.js';
import { convexSheet } from '../../src/engine/classify/convexity.js';
import { iv } from '../../src/engine/num/interval.js';

const run = sheet => solve(build(sheet));
const shown = r => [r.x, ...r.alts.map(a => a.x)].map(x => x[0]).sort((a, b) => a - b);
const near = (got, want) => got.length === want.length && got.every((v, i) => Math.abs(v - want[i]) < 1e-6);

test('cleaning a root never moves it onto another root', () => {
  for (const [sheet, want] of [['exp(x) - 1 = 2 * x\nx between -1 and 3', [0, 1.2564312086261697]], ['sqrt(x) = x / 2\nx between 0 and 10', [0, 4]]]) ok(near(shown(run(sheet)), want), sheet);
});

test('a complete root search lists every root', () => {
  const r = run('sin(x) = 0\nx between -20 and 20');
  ok(near(shown(r), Array.from({ length: 13 }, (_, i) => (i - 6) * Math.PI)), String(shown(r)));
  eq(run('sin(1 / x) = 0\nx between 0.1 and 1').alts.length, 2);
});

test('a list longer than the page shows says that it is cut', () => {
  const r = run('sin(x) = 0\nx between -80 and 80');
  eq(r.alts.length, 40);
  ok(r.notes.some(n => n.code === 'N_ANSWERS_CUT'));
});

test('an answer a rounding error outside its box is put back on the edge', () => {
  eq(run('maximize 3*x^0+5*x+7*x^2-4*x^3-x^4+3*x^5+5*x^6\nx between -2 and 2').x, [2]);
});

test('a tiny goal is never traded for zero', () => {
  eq(run('maximize x^3\nx between -1e-9 and 1e-9').x, [1e-9]);
});

test('a defined name is read through by the proofs', () => {
  eq(run('x between 0 and 2\ny between 0 and 2\nx ^ 2 + y ^ 2 = 1\nx = y').trust, 'enclosed');
});

test('reciprocals and norms of positive parts are convex', () => {
  for (const s of ['minimize 1 / x + x\nx >= 0.1', 'minimize x^-2 + x\nx >= 0.1', 'minimize sqrt(1 + x^2) - x / 2']) eq(run(s).trust, 'verified');
});

test('a quadratic goal convex along its equations is verified, a concave one is not', () => {
  eq(run('maximize x * y\nx + y = 10\nx >= 0\ny >= 0').trust, 'verified');
  eq(run('minimize x * y\nx + y = 10\nx >= 0\ny >= 0').trust, 'unproven');
  const convex = s => convexOnEqualities(exactQuadratic(build(s)));
  eq(convex('minimize x^2 - y^2\nx + y = 4\nx >= 0'), true);
  eq(convex('minimize x * y\nx >= 0\ny >= 0'), false);
  eq(convex('minimize x^2 + 4*x*y + y^2'), false);
  eq(convex('minimize x^2 + 2*x*y + y^2 + z^2'), true);
});

test('the wider convex forms need a positive part and refuse everything else', () => {
  const flags = sheet => {
    const M = build(sheet);
    const lo = M.cons.length ? 0.1 : -Infinity;
    const model = { ints: M.ints, unk: M.unk, defs: M.defs, obj: { sign: M.obj.sign, node: M.obj.ast }, cons: [] };
    return convexSheet(model, M.unk.map(() => iv(lo, Infinity))).convex;
  };
  for (const s of ['minimize 1 / x\nx >= 0.1', 'minimize x^-1\nx >= 0.1', 'maximize -2 / x\nx >= 0.1', 'minimize sqrt(1 + x^2 + 3*y^2)']) eq(flags(s), true);
  for (const s of ['minimize 1 / x', 'minimize -1 / x\nx >= 0.1', 'minimize x^-1', 'minimize 1 / x^2\nx >= 0.1', 'minimize sqrt(x^2 - 1)', 'minimize sqrt(1 - x^2)', 'minimize x / y\nx >= 0.1\ny >= 0.1']) eq(flags(s), false);
});

test('an edge where the goal is infinite is never taken', () => {
  ok(run('minimize ln(x)\nx between 0 and 5').f > -100);
});

const others = sheet => run(sheet).alts.map(a => a.x[0]);

test('an unfinished search still lists the roots it proved', () => {
  ok(near(shown(run('x * sin(x) = 0\nx between -4 and 4')), [-Math.PI, 0, Math.PI]));
});

test('a listed root obeys the limits and is listed once', () => {
  ok(near(others('x * (x - 1) = 0\nx > 0\nx < 2'), []));
  ok(near(others('x * (x - 3)^2 = 0\nx > 0\nx < 5'), []));
  for (const s of ['sin(x) = 0\nx > 0\nx < 10', 'sin(x) = 0\nx > 0\nx <= 9.42477796076938']) ok(near(shown(run(s)), [Math.PI, 2 * Math.PI, 3 * Math.PI]), s + ' ' + shown(run(s)));
});
