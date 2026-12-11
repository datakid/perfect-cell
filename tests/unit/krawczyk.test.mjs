import { test, eq, ok } from '../lib/t.mjs';
import { point, iv, ivSub, ivMul, ivPowInt, nextDown, nextUp } from '../../src/engine/num/interval.js';
import { classifyBox, krawczykImage } from '../../src/engine/solvers/krawczyk.js';

const f1 = x => ivSub(ivPowInt(x, 2), point(2));
const j1 = x => ivMul(point(2), x);

function oneD(lo, hi, c = (lo + hi) / 2) {
  const X = iv(lo, hi);
  return [[X], [c], [f1(point(c))], [[j1(X)]], [[1 / (2 * c)]]];
}

test('a box around a simple root is proven to hold exactly one', () => {
  const args = oneD(1, 2, 1.5);
  eq(classifyBox(...args), 'unique');
  const { K } = krawczykImage(...args);
  ok(K[0].lo < Math.SQRT2 && Math.SQRT2 < K[0].hi);
  ok(K[0].lo > 1 && K[0].hi < 2);
});

test('a box without a root is excluded', () => {
  eq(classifyBox(...oneD(2, 3, 2.5)), 'excluded');
  eq(classifyBox(...oneD(-1.2, 1.2, 0.5)) === 'excluded', false);
  eq(classifyBox(...oneD(0.1, 1.2, 0.65)), 'excluded');
});

test('a box where the derivative can vanish stays unresolved', () => {
  eq(classifyBox(...oneD(0, 2, 1)), 'unresolved');
  eq(classifyBox(...oneD(-1, 2, 1)), 'unresolved');
});

test('a double root is never called unique', () => {
  const X = iv(-1, 1);
  const fx = x => ivPowInt(x, 2);
  const jx = x => ivMul(point(2), x);
  for (const c of [0.5, -0.5, 0.25]) eq(classifyBox([X], [c], [fx(point(c))], [[jx(X)]], [[1 / (2 * c)]]) === 'unique', false);
});

test('a box that holds two roots is never called unique', () => {
  const X = iv(-2, 2);
  const g = x => ivSub(ivPowInt(x, 2), point(1));
  const J = ivMul(point(2), X);
  for (const c of [0.5, 1, 1.5]) eq(classifyBox([X], [c], [g(point(c))], [[J]], [[1 / (2 * c)]]) === 'unique', false);
});

test('touching the box boundary is not interior', () => {
  const at = (lo, hi, fc = 0.25) => [[iv(lo, hi)], [1.5], [point(fc)], [[point(1)]], [[1]]];
  let lo = 1;
  for (let i = 0; i < 50; i++) {
    const next = krawczykImage(...at(lo, 2)).K[0].lo;
    if (next === lo) break;
    lo = next;
  }
  eq(krawczykImage(...at(lo, 2)).K[0].lo, lo);
  eq(classifyBox(...at(lo, 2)), 'unresolved');
  eq(classifyBox(...at(nextDown(lo), 2)), 'unique');
  let hi = 2;
  for (let i = 0; i < 50; i++) {
    const next = krawczykImage(...at(1, hi, -0.25)).K[0].hi;
    if (next === hi) break;
    hi = next;
  }
  eq(krawczykImage(...at(1, hi, -0.25)).K[0].hi, hi);
  eq(classifyBox(...at(1, hi, -0.25)), 'unresolved');
  eq(classifyBox(...at(1, nextUp(hi), -0.25)), 'unique');
});

test('an image that only touches the box is not an exclusion', () => {
  const at = (lo, hi, fc) => [[iv(lo, hi)], [1.5], [point(fc)], [[point(1)]], [[1]]];
  const khi = krawczykImage(...at(1, 2, 0.25)).K[0].hi;
  eq(krawczykImage(...at(khi, 2, 0.25)).K[0].hi, khi);
  eq(classifyBox(...at(khi, 2, 0.25)), 'unresolved');
  eq(classifyBox(...at(nextUp(khi), 2, 0.25)), 'excluded');
  const klo = krawczykImage(...at(1, 2, -0.25)).K[0].lo;
  eq(krawczykImage(...at(1, klo, -0.25)).K[0].lo, klo);
  eq(classifyBox(...at(1, klo, -0.25)), 'unresolved');
  eq(classifyBox(...at(1, nextDown(klo), -0.25)), 'excluded');
});

test('a two dimensional system is classified with a matrix preconditioner', () => {
  const g = (x, y) => [ivSub(ivPowInt(x, 2), point(2)), ivSub(x, y)];
  const X = iv(1.3, 1.6), Y = iv(1.3, 1.6);
  const c = [1.45, 1.45];
  const fc = g(point(c[0]), point(c[1]));
  const J = [[ivMul(point(2), X), point(0)], [point(1), point(-1)]];
  const Yinv = [[1 / (2 * c[0]), 0], [1 / (2 * c[0]), -1]];
  eq(classifyBox([X, Y], c, fc, J, Yinv), 'unique');
  const far = iv(2, 3);
  const Jf = [[ivMul(point(2), far), point(0)], [point(1), point(-1)]];
  eq(classifyBox([far, far], [2.5, 2.5], g(point(2.5), point(2.5)), Jf, [[0.2, 0], [0.2, -1]]), 'excluded');
});

test('invalid inputs are unresolved, never excluded', () => {
  const [box, c, fc, J, Y] = oneD(1, 2, 1.5);
  eq(classifyBox([], [], [], [], []), 'unresolved');
  eq(classifyBox(box, [3], fc, J, Y), 'unresolved');
  eq(classifyBox(box, [NaN], fc, J, Y), 'unresolved');
  eq(classifyBox([iv(1, Infinity)], c, fc, J, Y), 'unresolved');
  eq(classifyBox(box, c, [iv(-Infinity, Infinity)], J, Y), 'unresolved');
  eq(classifyBox(box, c, fc, [[iv(-Infinity, Infinity)]], Y), 'unresolved');
  eq(classifyBox(box, c, fc, J, [[NaN]]), 'unresolved');
  eq(classifyBox(box, c, fc, J, [[Infinity]]), 'unresolved');
  eq(classifyBox(box, c, fc, J, [[1, 2]]), 'unresolved');
  eq(classifyBox(box, c, [fc[0], fc[0]], J, Y), 'unresolved');
  eq(classifyBox(box, [1.5, 1.5], fc, J, Y), 'unresolved');
  eq(classifyBox(box, c, fc, [[J[0][0], J[0][0]]], Y), 'unresolved');
  eq(krawczykImage(box, [3], fc, J, Y), null);
});

test('overflow inside the computation is unresolved, not an exclusion', () => {
  const box = [iv(1, 2)];
  eq(classifyBox(box, [1.5], [iv(1e308, 1e308)], [[point(1)]], [[10]]), 'unresolved');
  eq(classifyBox(box, [1.5], [iv(-1e308, -1e308)], [[point(1)]], [[10]]), 'unresolved');
  eq(krawczykImage(box, [1.5], [iv(1e308, 1e308)], [[point(1)]], [[10]]), null);
  eq(classifyBox(box, [1.5], [iv(-Infinity, Infinity)], [[point(1)]], [[1]]), 'unresolved');
});

test('domain doubt anywhere blocks both exclusion and proof', () => {
  const [box, c, fc, J, Y] = oneD(1, 2, 1.5);
  const doubtful = a => ({ lo: a.lo, hi: a.hi, d: true });
  eq(classifyBox(box, c, [doubtful(fc[0])], J, Y), 'unresolved');
  eq(classifyBox(box, c, fc, [[doubtful(J[0][0])]], Y), 'unresolved');
  eq(classifyBox([doubtful(box[0])], c, fc, J, Y), 'unresolved');
  const far = oneD(2, 3, 2.5);
  eq(classifyBox(far[0], far[1], [doubtful(far[2][0])], far[3], far[4]), 'unresolved');
});

test('random monotone problems never yield a false exclusion or false uniqueness', () => {
  let s = 99;
  const rand = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let excluded = 0, unique = 0;
  for (let i = 0; i < 400; i++) {
    const root = 0.5 + rand() * 2, a = 0.5 + rand() * 3;
    const near = rand() < 0.6, w = 0.05 + rand() * 0.5;
    const lo = near ? root - rand() * w : root + (rand() * 6 - 3), hi = near ? root + rand() * w + 1e-3 : lo + 0.01 + rand() * 3;
    const c = lo + (hi - lo) * rand();
    const X = iv(lo, hi);
    const f = x => ivMul(point(a), ivSub(ivPowInt(x, 3), point(root * root * root)));
    const J = ivMul(point(3 * a), ivPowInt(X, 2));
    const d = 3 * a * c * c;
    if (d === 0) continue;
    const r = classifyBox([X], [c], [f(point(c))], [[J]], [[1 / d]]);
    const holds = lo <= root && root <= hi;
    if (r === 'excluded') { excluded++; ok(!holds, 'excluded a box with the root'); }
    if (r === 'unique') { unique++; ok(holds, 'proved a root where none lies'); }
  }
  ok(excluded > 20 && unique > 20, excluded + ' ' + unique);
});

test('the image uses outward arithmetic', () => {
  const [box, c, fc, J, Y] = oneD(1, 2, 1.5);
  const { K, M } = krawczykImage(box, c, fc, J, Y);
  ok(K[0].lo < K[0].hi && M[0][0].lo < M[0][0].hi);
  eq(nextUp(K[0].lo) > K[0].lo, true);
});
