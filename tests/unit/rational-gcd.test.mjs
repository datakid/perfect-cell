import { test, eq } from '../lib/t.mjs';
import { Q } from '../../src/engine/num/rational.js';
import * as A from '../../src/engine/audit/rational.js';

const refGcd = (a, b) => {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) [x, y] = [y, x % y];
  return x;
};

const refRatio = (n, d) => {
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = refGcd(n, d);
  return g === 0n ? { n: 0n, d: 1n } : { n: n / g, d: d / g };
};

const same = (got, want, label) => eq([String(got.n), String(got.d)], [String(want.n), String(want.d)], label);

const rng = seed => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed;
};

const edges = [];
for (const e of [0, 1, 2, 8, 16, 31, 32, 33, 52, 53, 54, 63, 64, 65, 100, 127, 128, 129, 255, 256, 300]) {
  const p = 1n << BigInt(e);
  for (const v of [p - 1n, p, p + 1n]) if (v > 0n) edges.push(v);
}

const randomBig = next => {
  const words = 1 + (next() % 10);
  let v = 0n;
  for (let k = 0; k < words; k++) v = (v << 32n) | BigInt(next());
  v >>= BigInt(next() % 32);
  return v === 0n ? 1n : v;
};

const rational = next => {
  const mode = next() % 6;
  const n = randomBig(next) * (next() & 1 ? 1n : -1n);
  const d = randomBig(next);
  if (mode === 0) return refRatio(n, 1n);
  if (mode === 1) return refRatio(n * d, d * d);
  return refRatio(n, d);
};

const pairs = [];
{
  const next = rng(20260101);
  for (let i = 0; i < 1500; i++) pairs.push([rational(next), rational(next)]);
  for (const x of edges) for (const y of edges) if ((x + y) % 7n < 2n) pairs.push([refRatio(x, y), refRatio(y + 1n, x)]);
}

const ops = { add: (a, b) => refRatio(a.n * b.d + b.n * a.d, a.d * b.d), sub: (a, b) => refRatio(a.n * b.d - b.n * a.d, a.d * b.d), mul: (a, b) => refRatio(a.n * b.n, a.d * b.d), div: (a, b) => refRatio(a.n * b.d, a.d * b.n) };

for (const [label, lib] of [['Q', Q], ['audit', A]]) {
  test(label + ': add, sub, mul and div equal the reference on ' + pairs.length + ' pairs across every size seam', () => {
    for (const [name, want] of Object.entries(ops)) {
      for (const [a, b] of pairs) {
        if (name === 'div' && b.n === 0n) continue;
        same(lib[name](a, b), want(a, b), label + ' ' + name + ' ' + a.n + '/' + a.d + ' , ' + b.n + '/' + b.d);
      }
    }
  });

  test(label + ': ratio reduces, fixes the sign and rejects a zero denominator', () => {
    const next = rng(77);
    for (let i = 0; i < 2000; i++) {
      const n = randomBig(next) * (next() & 1 ? 1n : -1n);
      const d = randomBig(next) * (next() & 1 ? 1n : -1n);
      const g = refGcd(n, d);
      const mul = BigInt(1 + (next() % 1000));
      same(lib.ratio(n * mul, d * mul), refRatio(n, d), label + ' ratio');
      eq(g > 0n, true);
    }
    for (const v of edges) {
      same(lib.ratio(v, v), { n: 1n, d: 1n });
      same(lib.ratio(0n, v), { n: 0n, d: 1n });
      same(lib.ratio(-v, 1n), { n: -v, d: 1n });
      same(lib.ratio(v * 6n, v * 4n), { n: 3n, d: 2n });
    }
    let thrown = false;
    try {
      lib.ratio(1n, 0n);
    } catch (e) {
      thrown = true;
    }
    eq(thrown, true);
  });
}
