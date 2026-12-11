import { test, eq, ok } from '../lib/t.mjs';
import { Q, bitLength } from '../../src/engine/num/rational.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);

const randBits = (r, k) => {
  let v = 0n;
  for (let got = 0; got < k; got += 30) v = (v << 30n) | BigInt(Math.floor(r() * 2 ** 30));
  return v & ((1n << BigInt(k)) - 1n);
};

const randBig = (r, maxBits) => {
  const k = 1 + Math.floor(r() * maxBits);
  const v = randBits(r, k) | (1n << BigInt(k - 1));
  return r() < 0.5 ? -v : v;
};

const randQ = (r, maxBits = 60) => {
  if (r() < 0.1) return Q.from(0);
  let d = randBig(r, maxBits);
  if (d < 0n) d = -d;
  return Q.ratio(randBig(r, maxBits), d);
};

const randNonZero = (r, maxBits) => {
  for (;;) {
    const v = randQ(r, maxBits);
    if (!Q.isZero(v)) return v;
  }
};

const randDouble = r => {
  for (;;) {
    u64[0] = (randBits(r, 32) << 32n) | randBits(r, 32);
    if (Number.isFinite(f64[0])) return f64[0];
  }
};

const gcd = (a, b) => {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
};

const normal = (v, msg) => {
  ok(typeof v.n === 'bigint' && typeof v.d === 'bigint', msg + ': bigints');
  ok(v.d > 0n, msg + ': positive denominator');
  ok(gcd(v.n, v.d) === (v.n === 0n ? v.d : 1n), msg + ': reduced');
  if (v.n === 0n) ok(v.d === 1n, msg + ': zero is 0/1');
};

const bitsOf = y => {
  f64[0] = y;
  return u64[0];
};

const fromBits = b => {
  u64[0] = b;
  return f64[0];
};

const POW_1024 = Q.ratio(1n << 1024n, 1n);

const correctlyRounded = (v, y) => {
  const a = Q.abs(v);
  const mag = Math.abs(y);
  if (mag === Infinity) return Q.cmp(a, Q.sub(POW_1024, Q.ratio(1n << 970n, 1n))) >= 0;
  const here = Q.fromDouble(mag);
  const below = mag === 0 ? Q.from(0) : Q.fromDouble(fromBits(bitsOf(mag) - 1n));
  const above = mag === Number.MAX_VALUE ? POW_1024 : Q.fromDouble(fromBits(bitsOf(mag) + 1n));
  const even = (bitsOf(mag) & 1n) === 0n;
  const two = Q.from(2);
  const lo = mag === 0 ? Q.from(0) : Q.div(Q.add(here, below), two);
  const hi = Q.div(Q.add(here, above), two);
  const lower = mag === 0 ? 1 : Q.cmp(a, lo);
  const upper = Q.cmp(a, hi);
  return (lower > 0 || (lower === 0 && even)) && (upper < 0 || (upper === 0 && even));
};

const wide = r => {
  const v = randNonZero(r, 200);
  const k = Math.floor(r() * 2700) - 1350;
  return Q.mul(v, k >= 0 ? Q.ratio(1n << BigInt(k), 1n) : Q.ratio(1n, 1n << BigInt(-k)));
};

test('P-rat: results are always reduced with a positive denominator and zero is 0/1', () => {
  const r = rng(11);
  for (let i = 0; i < 1500; i++) {
    const a = randQ(r);
    const b = randQ(r);
    normal(a, 'input');
    normal(Q.add(a, b), 'add');
    normal(Q.sub(a, b), 'sub');
    normal(Q.mul(a, b), 'mul');
    normal(Q.neg(a), 'neg');
    normal(Q.abs(a), 'abs');
    if (!Q.isZero(b)) normal(Q.div(a, b), 'div');
  }
});

test('P-rat: field laws on random values', () => {
  const r = rng(12);
  for (let i = 0; i < 1500; i++) {
    const a = randQ(r);
    const b = randQ(r);
    const c = randQ(r);
    eq(Q.add(a, b), Q.add(b, a));
    eq(Q.mul(a, b), Q.mul(b, a));
    eq(Q.add(Q.add(a, b), c), Q.add(a, Q.add(b, c)));
    eq(Q.mul(Q.mul(a, b), c), Q.mul(a, Q.mul(b, c)));
    eq(Q.mul(a, Q.add(b, c)), Q.add(Q.mul(a, b), Q.mul(a, c)));
    eq(Q.sub(a, a), Q.from(0));
    eq(Q.add(a, Q.neg(a)), Q.from(0));
    eq(Q.add(a, Q.from(0)), a);
    eq(Q.mul(a, Q.from(1)), a);
    eq(Q.neg(Q.neg(a)), a);
    eq(Q.sub(Q.add(a, b), b), a);
    if (!Q.isZero(b)) {
      eq(Q.mul(Q.div(a, b), b), a);
      eq(Q.div(Q.mul(a, b), b), a);
    }
  }
});

test('P-rat: cmp and sign agree with subtraction and with each other', () => {
  const r = rng(13);
  for (let i = 0; i < 1500; i++) {
    const a = randQ(r);
    const b = r() < 0.15 ? a : randQ(r);
    eq(Q.cmp(a, b), Q.sign(Q.sub(a, b)));
    eq(Q.cmp(a, b), 0 - Q.cmp(b, a));
    eq(Q.cmp(a, a), 0);
    eq(Q.sign(Q.abs(a)), Q.isZero(a) ? 0 : 1);
    eq(Q.sign(Q.neg(a)), 0 - Q.sign(a));
  }
});

test('P-rat: toNumber is correctly rounded over the whole double range, including subnormals and overflow', () => {
  const r = rng(14);
  for (let i = 0; i < 4000; i++) {
    const v = wide(r);
    const y = Q.toNumber(v);
    ok(correctlyRounded(v, y), 'positive ' + Q.toString(v).slice(0, 80) + ' gave ' + y);
    eq(Q.toNumber(Q.neg(v)), -y);
  }
});

test('P-rat: toNumber of exact binary fractions equals the scaled integer conversion', () => {
  const r = rng(15);
  for (let i = 0; i < 3000; i++) {
    const n = randBig(r, 120);
    const k = Math.floor(r() * 900);
    const expected = Number(n) * 2 ** -k;
    if (Math.abs(expected) < 2 ** -1000) continue;
    eq(Q.toNumber(Q.ratio(n, 1n << BigInt(k))), expected);
  }
});

test('P-rat: fromDouble is exact, and toNumber returns the same double for 2000 random bit patterns', () => {
  const r = rng(16);
  for (let i = 0; i < 2000; i++) {
    const x = randDouble(r);
    const v = Q.fromDouble(x);
    normal(v, 'fromDouble');
    eq(Q.toNumber(v), x === 0 ? 0 : x);
    eq(Q.sign(v), Math.sign(x) + 0);
    ok(bitLength(v.d) <= 1075 && (v.d & (v.d - 1n)) === 0n, 'denominator is a power of two');
  }
});

test('P-rat: fromDecimal of the shortest text of a double gives back that double (1000 random doubles)', () => {
  const r = rng(17);
  for (let i = 0; i < 1000; i++) {
    const x = randDouble(r);
    const text = String(x);
    const v = Q.fromDecimal(text);
    normal(v, text);
    eq(Q.toNumber(v), x === 0 ? 0 : x, text);
  }
});

test('P-rat: fromDecimal of plain decimals matches the integer arithmetic done by hand', () => {
  const r = rng(18);
  for (let i = 0; i < 800; i++) {
    const whole = randBits(r, 1 + Math.floor(r() * 60));
    const frac = randBits(r, 1 + Math.floor(r() * 40)).toString();
    const sign = r() < 0.5 ? '-' : '';
    const text = sign + whole + '.' + frac;
    const expected = Q.ratio(BigInt(sign + whole + frac), 10n ** BigInt(frac.length));
    eq(Q.fromDecimal(text), expected, text);
    const e = Math.floor(r() * 40) - 20;
    const scaled = Q.fromDecimal(text + 'e' + e);
    eq(scaled, Q.mul(expected, e >= 0 ? Q.ratio(10n ** BigInt(e), 1n) : Q.ratio(1n, 10n ** BigInt(-e))), text + 'e' + e);
  }
});

test('P-rat: from and toString round-trip', () => {
  const r = rng(19);
  for (let i = 0; i < 1000; i++) {
    const v = randQ(r, 100);
    eq(Q.from(Q.toString(v)), v);
  }
});
