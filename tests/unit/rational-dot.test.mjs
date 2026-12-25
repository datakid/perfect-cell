import { test, eq } from '../lib/t.mjs';
import { Q } from '../../src/engine/num/rational.js';

const rng = seed => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed;
};

const reference = (a, x) => a.reduce((s, v, j) => (Q.isZero(v) ? s : Q.add(s, Q.mul(v, x[j]))), Q.from(0));
const text = q => Q.toString(q);

const big = next => {
  let v = 0n;
  for (let k = 0, w = 1 + (next() % 4); k < w; k++) v = (v << 32n) | BigInt(next());
  return v + 1n;
};

const entry = (next, mode) => {
  const r = next() % 10;
  if (r < 3) return Q.from(0);
  const sign = next() & 1 ? 1n : -1n;
  if (mode === 0) return Q.ratio(sign * BigInt(next() % 50), 1n);
  if (mode === 1) return Q.ratio(sign * BigInt(1 + (next() % 999)), BigInt([1, 2, 4, 5, 10, 100, 1000][next() % 7]));
  return Q.ratio(sign * big(next), big(next));
};

test('Q.dot equals the sum of products on 1200 random vectors: whole, decimal and wide fractions, zeros, any length up to 90', () => {
  const next = rng(31337);
  for (let t = 0; t < 1200; t++) {
    const n = next() % 91;
    const a = Array.from({ length: n }, () => entry(next, t % 3));
    const x = Array.from({ length: n }, () => entry(next, (t >> 1) % 3));
    eq(text(Q.dot(a, x)), text(reference(a, x)), 'vector ' + t + ' length ' + n);
  }
});

test('Q.dot: empty, all-zero and single-term vectors', () => {
  eq(text(Q.dot([], [])), '0');
  eq(text(Q.dot([Q.from(0), Q.from(0)], [Q.ratio(3n, 7n), Q.from(2)])), '0');
  eq(text(Q.dot([Q.ratio(2n, 3n)], [Q.ratio(9n, 4n)])), '3/2');
  eq(text(Q.dot([Q.from(5), Q.from(-5)], [Q.from(2), Q.from(2)])), '0');
});

test('Q.dot: the same x read for many rows, and an x changed between calls, give the right sums', () => {
  const x = [Q.ratio(1n, 3n), Q.ratio(5n, 7n), Q.from(2)];
  const rows = [[Q.from(3), Q.from(7), Q.from(1)], [Q.ratio(1n, 2n), Q.from(0), Q.ratio(-1n, 5n)], [Q.from(0), Q.from(0), Q.from(1)]];
  for (let pass = 0; pass < 2; pass++) for (const r of rows) eq(text(Q.dot(r, x)), text(reference(r, x)));
  x[1] = Q.ratio(11n, 13n);
  for (const r of rows) eq(text(Q.dot(r, x)), text(reference(r, x)));
  x[2] = Q.ratio(1n, 1000003n);
  for (const r of rows) eq(text(Q.dot(r, x)), text(reference(r, x)));
});

test('Q.dot does not change its arguments', () => {
  const a = [Q.ratio(1n, 3n), Q.from(0), Q.from(2)];
  const x = [Q.ratio(3n, 5n), Q.from(4), Q.ratio(-1n, 2n)];
  const before = JSON.stringify([a, x], (k, v) => (typeof v === 'bigint' ? String(v) : v));
  Q.dot(a, x);
  eq(JSON.stringify([a, x], (k, v) => (typeof v === 'bigint' ? String(v) : v)), before);
});
