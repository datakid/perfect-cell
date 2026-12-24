import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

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

test('a sum of reciprocals is verified only at its minimum', () => {
  const least = terms => terms.reduce((t, [a, b]) => t + 2 * Math.sqrt(a / b), 0);
  const terms = [[5, 17], [3, 11], [60, 2], [10, 2], [700000, 10], [8000, 1000]];
  const r = run('minimize ' + terms.map(([a, b], i) => `${a} / x${i} + x${i} / ${b}`).join(' + ') + '\n' + terms.map((_, i) => `x${i} >= 0.1`).join('\n'));
  ok(r.trust !== 'verified' || Math.abs(r.f - least(terms)) < 1e-6 * r.f, r.trust + ' ' + r.f);
});

test('cleaning never trades a root of a large equation for zero or the start value', () => {
  for (const [sheet, want] of [['x^2 = 1463132160000\nx >= 0', 1209600], ['x^3 = 68921000000', 4100], ['x^2 = 4 weeks^2\nx >= 0', 1209600]]) {
    const x = run(sheet).x[0];
    ok(Math.abs(x - want) < 1e-6 * want, sheet + ' ' + x);
  }
});

test('cleaning keeps a tiny root', () => {
  ok(Math.abs(run('x^2 = 1.681e-11\nx >= 0').x[0] - 4.1e-6) < 1e-8);
});
