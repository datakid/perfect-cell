import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { boxedAnswer } from '../../src/engine/solvers/box-search.js';
import { findGap } from '../../src/engine/solvers/gap-sheet.js';
import { Budget } from '../../src/engine/budget.js';

const meter = () => ({ work: 0, limit: Infinity, next: Infinity, beat() {}, notes: [] });
const direct = sheet => boxedAnswer(build(sheet), meter());

const evalPoly = (cs, x) => cs.reduce((a, c, k) => a + c * x ** k, 0);
const text = cs => cs.map((c, k) => (c < 0 ? '- ' : '+ ') + Math.abs(c) + ' * x^' + k).join(' ').replace(/^\+ /, '');

const randomPolys = seed => {
  let s = seed;
  const next = () => (s = s * 16807 % 2147483647) / 2147483647;
  const boxes = [[-8, -6], [-5, -3], [-2, 2], [0, 5], [2, 6], [-4, 0], [1, 3]];
  const out = [];
  for (let i = 0; i < 60; i++) {
    const deg = 4 + Math.floor(next() * 3);
    const cs = Array.from({ length: deg + 1 }, (_, k) => (k === deg ? 1 + Math.floor(next() * 8) : Math.round(next() * 14 - 5)));
    out.push({ cs, box: boxes[Math.floor(next() * boxes.length)], dir: next() < 0.6 ? 'maximize' : 'minimize' });
  }
  return out;
};

test('a polynomial goal over a box is optimal at the best point inside the box', () => {
  for (const { cs, box, dir } of randomPolys(7)) {
    const sheet = `${dir} ${text(cs)}\nx between ${box[0]} and ${box[1]}`;
    const r = solve(build(sheet));
    let best = dir === 'maximize' ? -Infinity : Infinity;
    for (let i = 0; i <= 20000; i++) {
      const v = evalPoly(cs, box[0] + (box[1] - box[0]) * i / 20000);
      best = dir === 'maximize' ? Math.max(best, v) : Math.min(best, v);
    }
    eq(r.status, 'optimal', sheet);
    const slack = 1e-12 * (1 + Math.abs(r.x[0]));
    ok(r.x[0] >= box[0] - slack && r.x[0] <= box[1] + slack, sheet + ' x=' + r.x[0]);
    ok(Math.abs(r.f - best) <= 1e-5 * (1 + Math.abs(best)), sheet + ' ' + [r.f, best]);
  }
});

test('the two sheets from the board answer on the edge of their box', () => {
  const a = solve(build('maximize -2 - 2 * x - 3 * x^2 - 2 * x^3 - 3 * x^4 + 8 * x^5 + 1 * x^6\nx between -5 and -3'));
  eq([a.status, a.x[0], Math.round(a.f)], ['optimal', -3, -1427]);
  const b = solve(build('maximize -1 * x + 1 * x^2 + 3 * x^3 + 3 * x^4\nx between -5 and 1'));
  eq([b.status, b.x[0], Math.round(b.f)], ['optimal', -5, 1530]);
});

test('a goal over several unknowns stays inside the box and finds the corner', () => {
  const r = solve(build('minimize (x - 2)^2 + (y - 3)^2\nx between 0 and 1\ny between 0 and 1'));
  eq([r.status, r.x[0], r.x[1]], ['optimal', 1, 1]);
  const names = Array.from({ length: 40 }, (_, i) => 'v' + (i + 1));
  const big = solve(build(`minimize ${names.map(v => v + '^2').join(' + ')}\n${names.map(v => `${v} between 1 and 2`).join('\n')}`));
  eq(big.status, 'optimal');
  ok(Math.abs(big.f - 40) < 1e-9, String(big.f));
  ok(big.x.every(v => v >= 1 && v <= 2));
});

test('a box that is one micro-interval wide still gets its best edge', () => {
  const r = direct('maximize x^3\nx between -1e-9 and 1e-9');
  ok(Math.abs(r.x[0] - 1e-9) < 1e-15, String(r.x[0]));
});

test('an empty box is not searched', () => {
  eq(direct('maximize x^3\nx >= 5\nx <= 3'), null);
});

test('an equation next to the box keeps the old route and its answer', () => {
  const r = solve(build('minimize x^4 + y^4\nx + y = 4\nx between 0 and 10\ny between 0 and 10'));
  ok(Math.abs(r.x[0] - 2) < 1e-6 && Math.abs(r.x[1] - 2) < 1e-6, String(r.x));
});

test('a goal that is infinite inside the box keeps the old route and its status', () => {
  eq(solve(build('maximize 1 / x\nx between -2 and 2')).status, 'unbounded');
  const ln = solve(build('minimize ln(x)\nx between 0 and 5'));
  ok(ln.f > -100, String(ln.f));
});

test('a goal with a pole between the sample points is not taken by the box route', () => {
  const r = solve(build('maximize 1 / (x - 0.3)\nx between 0 and 1'));
  ok(!r.method.includes('inside the box'), r.method);
  const q = solve(build('maximize x^3 - x\nx between -1 and 2'));
  ok(!q.method.includes('inside the box'), q.method);
});

test('no gap certificate is asked for when the goal is infinite at the middle of the box', () => {
  eq(findGap(build('maximize 1 / x\nx between -2 and 2'), new Budget(3e7)), null);
});

test('whole numbers keep the old route', () => {
  const r = solve(build('x is whole\nminimize (x - 2.4)^2\nx between 0 and 10'));
  eq(r.x[0], 2);
  ok(!r.method.includes('inside the box'), r.method);
});

test('a sheet with a broken line keeps the old route', () => {
  const r = solve(build('minimize x^2\nx between 1 and 3\nzz $$ 9'));
  ok(!r.method.includes('inside the box'), r.method);
});

test('the box route names its method and counts its starting points', () => {
  const r = solve(build('maximize -2 - 2 * x - 3 * x^2 - 2 * x^3 - 3 * x^4 + 8 * x^5 + 1 * x^6\nx between -5 and -3'));
  ok(r.method.includes('inside the box'), r.method);
  ok(r.notes.some(n => n.code === 'N_STARTS_AGREE'), JSON.stringify(r.notes.map(n => n.code)));
});

test('a basin narrower than the sampling grid is found by the interval search and the starting-points note is dropped', () => {
  const r = solve(build('minimize 0 + 0.01*x^2 - 1/(1 + 1000000*(x-3.0037)^2)\nx between -5 and 5'));
  eq(r.trust, 'enclosed');
  ok(Math.abs(r.x[0] - 3.0037) < 1e-3, String(r.x[0]));
  eq(r.notes.some(n => n.code === 'N_STARTS_AGREE'), false);
});

test('a goal that is undefined on part of the box keeps the old route', () => {
  const r = solve(build('minimize sqrt(x) - x\nx between -1 and 4'));
  ok(!r.method.includes('inside the box'), r.method);
});

test('the best of several separated starting points wins over the best single sample', () => {
  const a = direct('minimize 0 - 0.9 / (1 + ((x + 2.5) / 0.2)^2) - 1 / (1 + ((x - 2.5098) / 0.02)^2)\nx between -5 and 5');
  ok(a.f === undefined && Math.abs(a.x[0] - 2.5098) < 1e-3, String(a.x));
  eq(a.tried, 8);
  eq(a.agree, 1);
});

test('a long narrow valley is walked to its bottom', () => {
  const a = direct('minimize (x + y - 2)^2 + 0.0004 * (x - y - 1)^2\nx between -5 and 5\ny between -5 and 5');
  ok(Math.abs(a.x[0] - 1.5) < 1e-4 && Math.abs(a.x[1] - 0.5) < 1e-4, String(a.x));
});

test('equally good peaks give the first one along the unknown', () => {
  const r = direct('maximize sin(x)\nx between 0 and 10');
  ok(Math.abs(r.x[0] - Math.PI / 2) < 1e-6, String(r.x[0]));
});

test('a strict box answers with the limit it approaches, marked not attained', () => {
  const r = solve(build('maximize -2 - 2 * x - 3 * x^2 - 2 * x^3 - 3 * x^4 + 8 * x^5 + 1 * x^6\nx > -5\nx < -3'));
  eq(r.status, 'optimal');
  eq(r.x[0], -3);
  eq(r.attained, false);
  ok(r.notes.some(n => n.code === 'N_STRICT_APPROACHED'), r.notes.map(n => n.code).join());
});

test('a box that strict rules leave empty is not searched', () => {
  const P = 'maximize -2 - 2 * x - 3 * x^2 - 2 * x^3 - 3 * x^4 + 8 * x^5 + 1 * x^6\n';
  for (const rules of ['x > -3\nx < -3', 'x > -3\nx <= -3']) {
    eq(direct(P + rules), null);
    eq(solve(build(P + rules)).status, 'infeasible');
  }
});

test('a two-unknown box answer whose proof is large keeps the answer and drops the proven label', () => {
  const r = solve(build('x between -1 and 1\ny between 1 and 4\nmaximize 3 + -9 * x^4 + 1 * x^5 + -8 * x^6 + -8 * y^1 + 3 * y^2 + 1 * y^3 + 8 * y^4 + -8 * y^5 + 4 * y^6'));
  eq(r.status, 'optimal');
  eq(r.f, 10323);
  eq(r.x[1], 4);
  eq(r.trust, 'unproven');
});

test('a box answer whose proof is small keeps the proven label', () => {
  const r = solve(build('maximize -2 - 2 * x - 3 * x^2 - 2 * x^3 - 3 * x^4 + 8 * x^5 + 1 * x^6\nx between -5 and -3'));
  eq(r.trust, 'enclosed');
});
