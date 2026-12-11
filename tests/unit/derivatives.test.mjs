import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { jacobian, seed } from '../../src/engine/eval/forward.js';
import { gradient } from '../../src/engine/eval/reverse.js';

const model = text => build('vary x, y\n' + text);
const fwd = (m, x) => { const J = jacobian(m, x); return J.of(m.cons[0].la).g; };
const rev = (m, x) => gradient(m, x, m.cons[0].la).g;
const near = (a, b, tol = 1e-12) => a.every((v, i) => Math.abs(v - b[i]) <= tol * (1 + Math.abs(b[i])));

test('forward mode gives the textbook derivative of each operator', () => {
  const m = model('x * y + 3 * x - y / x + x ^ 3 <= 0');
  const x = 2, y = 5;
  const g = Array.from(fwd(m, [x, y]));
  ok(near(g, [y + 3 + y / (x * x) + 3 * x * x, x - 1 / x]), 'got ' + g);
});

test('reverse mode agrees with forward mode on every operator and function', () => {
  const sheets = ['x * y <= 0', 'x / y <= 0', 'x ^ 3 + y ^ 2 <= 0', 'x ^ y <= 0', '2 ^ x + y <= 0', '-x + y % <= 0', 'sqrt(x) + abs(y - 3) <= 0', 'sin(x) * cos(y) + tan(x / 4) <= 0', 'asin(x / 4) + acos(y / 8) + atan(x * y) <= 0', 'ln(x) + log(y) + exp(x / 3) <= 0', 'min(x, y, 3) + max(x, y) <= 0', 'round(x) + floor(y) + ceil(x) + sign(y) + x <= 0', 'a = x * y\nb = a + x\nb * a <= 0', 'k = 2\nx ^ k + y ^ k <= 0'];
  for (const s of sheets) {
    const m = model(s);
    eq(m.err, -1, s);
    for (const p of [[1.5, 2.5], [2.5, 1.25], [3.5, 5.5]]) ok(near(Array.from(fwd(m, p)), rev(m, p)), s + ' at ' + p + ': ' + Array.from(fwd(m, p)) + ' vs ' + rev(m, p));
  }
});

test('both agree with central differences at smooth points', () => {
  const sheets = ['x * y + x ^ 2 <= 0', 'sqrt(x) * exp(y / 5) <= 0', 'ln(x + y) / (1 + x) <= 0', 'x ^ y <= 0', 'sin(x) + cos(y) * atan(x) <= 0', 'a = x * y\nb = sqrt(a) + y\nb / a <= 0'];
  for (const s of sheets) {
    const m = model(s);
    const f = p => m.cons[0].l(m.run(p));
    for (const p of [[1.7, 2.3], [3.1, 0.9]]) {
      const fd = p.map((_, i) => { const h = 1e-6, a = p.slice(), b = p.slice(); a[i] += h; b[i] -= h; return (f(a) - f(b)) / (2 * h); });
      ok(near(rev(m, p), fd, 1e-5), s + ' at ' + p + ': ' + rev(m, p) + ' vs ' + fd);
      ok(near(Array.from(fwd(m, p)), fd, 1e-5), s);
    }
  }
});

test('derivatives pass through definitions and ignore constant exponents that are defined names', () => {
  const m = model('a = x * y\nb = a * a\nb - 2 * x <= 0');
  ok(near(rev(m, [2, 3]), [2 * 6 * 3 - 2, 2 * 6 * 2]));
  const k = model('k = 2\nx ^ k <= 0');
  ok(near(rev(k, [3, 1]), [6, 0]));
  eq(rev(k, [0, 1]), [0, 0]);
  const z = model('x ^ 2 + y ^ 3 <= 0');
  eq(rev(z, [0, 0]), [0, 0]);
  eq(Array.from(fwd(z, [0, 0])), [0, 0]);
});

test('abs, min, max and the step functions have their usual almost-everywhere slopes', () => {
  const m = model('abs(x) + min(x, y) + 3 * floor(x) + sign(y) <= 0');
  eq(rev(m, [2, 5]), [2, 0]);
  eq(rev(m, [-2, 5]), [-1 + 1, 0]);
  eq(rev(m, [6, 1]), [1, 1]);
});

test('the dual environment holds a value and a gradient for every slot', () => {
  const m = build('vary x\na = 3 * x\nb = a ^ 2\nb <= 100');
  const env = seed(m, [2]);
  eq(env.length, m.names.length);
  eq([env[m.idx.get('a')].v, Array.from(env[m.idx.get('a')].g)], [6, [3]]);
  eq([env[m.idx.get('b')].v, Array.from(env[m.idx.get('b')].g)], [36, [36]]);
});
