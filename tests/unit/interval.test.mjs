import { test, eq, ok, throws } from '../lib/t.mjs';
import {
  nextUp, nextDown, iv, point, entire, ivNeg, ivAdd, ivSub, ivMul, ivDiv, ivPct, ivAbs, ivMin, ivMax,
  ivRound, ivFloor, ivCeil, ivSign, ivSqrt, ivExp, ivLn, ivLog10, ivAsin, ivAcos, ivAtan, ivSin, ivCos, ivTan,
  ivPowInt, ivPow, width, mid, contains, containsZero, hull, intersect, interior, bisect, PI_LO, PI_HI
} from '../../src/engine/num/interval.js';
import { FIXTURES } from './interval-fixtures.mjs';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const buf = new DataView(new ArrayBuffer(8));
function ratOf(x) {
  buf.setFloat64(0, x);
  const hi = buf.getUint32(0), lo = buf.getUint32(4);
  const sign = hi >>> 31 ? -1n : 1n, e = (hi >>> 20) & 0x7ff;
  let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(lo);
  let ex;
  if (e === 0) ex = -1074; else { m |= 1n << 52n; ex = e - 1075; }
  return ex >= 0 ? [sign * m * (1n << BigInt(ex)), 1n] : [sign * m, 1n << BigInt(-ex)];
}
function ratOfDecimal(s) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/.exec(s);
  const frac = m[3] || '', e = Number(m[4] || 0) - frac.length;
  const n = BigInt(m[2] + frac) * (m[1] ? -1n : 1n);
  return e >= 0 ? [n * 10n ** BigInt(e), 1n] : [n, 10n ** BigInt(-e)];
}
const cmp = (a, b) => {
  const l = a[0] * b[1], r = b[0] * a[1];
  return l < r ? -1 : l > r ? 1 : 0;
};
const rat = {
  add: (a, b) => [a[0] * b[1] + b[0] * a[1], a[1] * b[1]],
  sub: (a, b) => [a[0] * b[1] - b[0] * a[1], a[1] * b[1]],
  mul: (a, b) => [a[0] * b[0], a[1] * b[1]],
  div: (a, b) => (b[0] < 0n ? [-a[0] * b[1], -a[1] * b[0]] : [a[0] * b[1], a[1] * b[0]])
};
const encloses = (r, q) => (r.lo === -Infinity || cmp(ratOf(r.lo), q) <= 0) && (r.hi === Infinity || cmp(q, ratOf(r.hi)) <= 0);

const randDouble = rand => (rand() < 0.5 ? -1 : 1) * Math.pow(2, rand() * 40 - 20) * (rand() < 0.1 ? 0 : rand());
function randInterval(rand) {
  if (rand() < 0.3) {
    const x = randDouble(rand);
    return [x, x];
  }
  const a = randDouble(rand), b = randDouble(rand);
  return [Math.min(a, b), Math.max(a, b)];
}
const pick = (rand, lo, hi) => Math.min(hi, Math.max(lo, lo + (hi - lo) * rand()));

test('nextUp and nextDown at landmarks', () => {
  eq(nextUp(1), 1 + Math.pow(2, -52));
  eq(nextDown(1), 1 - Math.pow(2, -53));
  eq(nextUp(0), 5e-324);
  eq(nextUp(-0), 5e-324);
  eq(nextDown(0), -5e-324);
  eq(nextDown(-0), -5e-324);
  eq(nextUp(-5e-324) === 0, true);
  eq(nextDown(5e-324), 0);
  eq(nextUp(Number.MAX_VALUE), Infinity);
  eq(nextDown(-Number.MAX_VALUE), -Infinity);
  eq(nextDown(Infinity), Number.MAX_VALUE);
  eq(nextUp(-Infinity), -Number.MAX_VALUE);
  eq(nextUp(Infinity), Infinity);
  eq(nextDown(-Infinity), -Infinity);
  ok(Number.isNaN(nextUp(NaN)) && Number.isNaN(nextDown(NaN)));
  eq(nextUp(-1), -(1 - Math.pow(2, -53)));
  eq(nextDown(-1), -(1 + Math.pow(2, -52)));
});

test('nextUp and nextDown are strict neighbours', () => {
  const rand = rng(11);
  for (let i = 0; i < 3000; i++) {
    const x = randDouble(rand);
    if (x === 0) continue;
    const u = nextUp(x), d = nextDown(x);
    ok(d < x && x < u, 'order at ' + x);
    eq(nextDown(u), x);
    eq(nextUp(d), x);
    const [n, q] = ratOf(x), [un, uq] = ratOf(u);
    ok(cmp([n, q], [un, uq]) < 0);
  }
});

test('pi enclosure brackets the true pi', () => {
  const pi = ratOfDecimal('3.14159265358979323846264338327950288419716939937510');
  ok(cmp(ratOf(PI_LO), pi) < 0 && cmp(pi, ratOf(PI_HI)) < 0);
});

test('iv rejects reversed and NaN bounds and normalises zero', () => {
  throws(() => iv(2, 1), /out of order/);
  throws(() => iv(NaN, 1), /out of order/);
  throws(() => iv(0, NaN), /out of order/);
  ok(Object.is(iv(-0, 0).lo, 0));
  ok(Object.is(point(-0).hi, 0));
  eq(entire(), { lo: -Infinity, hi: Infinity, d: false });
});

for (const [name, op, ref] of [['add', ivAdd, rat.add], ['sub', ivSub, rat.sub], ['mul', ivMul, rat.mul], ['div', ivDiv, rat.div]]) {
  test('random containment of exact ' + name, () => {
    const rand = rng(name.length * 977 + name.charCodeAt(0));
    let checked = 0;
    for (let i = 0; i < 3000; i++) {
      const [al, ah] = randInterval(rand), [bl, bh] = randInterval(rand);
      const r = op(iv(al, ah), iv(bl, bh));
      if (name === 'div' && bl <= 0 && bh >= 0) {
        eq(r, entire(false));
        continue;
      }
      for (let k = 0; k < 4; k++) {
        const x = pick(rand, al, ah), y = pick(rand, bl, bh);
        ok(encloses(r, ref(ratOf(x), ratOf(y))), name + ' ' + x + ' ' + y);
        checked++;
      }
    }
    ok(checked > 3000);
  });
}

test('outward widening is real: a rounded product is never its own bound', () => {
  const rand = rng(31);
  let strict = 0;
  for (let i = 0; i < 500; i++) {
    const x = randDouble(rand) || 1, y = randDouble(rand) || 1;
    const r = ivMul(point(x), point(y));
    if (r.lo < x * y && x * y < r.hi) strict++;
  }
  eq(strict, 500);
});

test('exact point cases', () => {
  const third = ivDiv(point(1), point(3));
  ok(cmp(rat.mul(ratOf(third.lo), [3n, 1n]), [1n, 1n]) <= 0 && cmp(rat.mul(ratOf(third.hi), [3n, 1n]), [1n, 1n]) >= 0);
  const tenth = ivMul(point(0.1), point(0.1));
  ok(encloses(tenth, rat.mul(ratOf(0.1), ratOf(0.1))));
  const p = ivPct(point(6.5));
  ok(p.lo < 0.065 && 0.065 < p.hi);
});

test('infinite and zero operands', () => {
  const z = ivMul(point(0), entire());
  ok(z.lo <= 0 && z.hi >= 0 && z.hi < 1e-300);
  const m = ivMul(iv(0, 1), entire());
  eq([m.lo, m.hi], [-Infinity, Infinity]);
  const s = ivSub(iv(-Infinity, 1), iv(-Infinity, 2));
  eq([s.lo, s.hi], [-Infinity, Infinity]);
  const a = ivAdd(iv(1, Infinity), point(5));
  eq(a.hi, Infinity);
  ok(a.lo < 6 && a.lo > 5.999999);
  const d = ivDiv(iv(1, Infinity), iv(1, Infinity));
  ok(d.lo <= 0 && d.lo >= -1e-300 && d.hi === Infinity);
  eq(ivDiv(iv(1, 2), iv(-1, 1)), entire(false));
  eq(ivDiv(point(0), point(0)), entire(false));
});

test('negation, abs, min, max, steps are exact', () => {
  eq(ivNeg(iv(-3, 2)), iv(-2, 3));
  eq(ivAbs(iv(-3, 2)), iv(0, 3));
  eq(ivAbs(iv(2, 5)), iv(2, 5));
  eq(ivAbs(iv(-5, -2)), iv(2, 5));
  eq(ivMin(iv(1, 5), iv(2, 3)), iv(1, 3));
  eq(ivMax(iv(1, 5), iv(2, 3)), iv(2, 5));
  eq(ivRound(iv(0.4, 2.5)), iv(0, 3));
  eq(ivRound(iv(-2.5, -0.4)), iv(-2, 0));
  eq(ivFloor(iv(-1.5, 2.5)), iv(-2, 2));
  eq(ivCeil(iv(-1.5, 2.5)), iv(-1, 3));
  eq(ivSign(iv(-3, 4)), iv(-1, 1));
  eq(ivSign(iv(2, 4)), iv(1, 1));
  eq(ivSign(iv(0, 0)), iv(0, 0));
});

const UNARY = {
  sqrt: ivSqrt, exp: ivExp, ln: ivLn, log: ivLog10, sin: ivSin, cos: ivCos, tan: ivTan, asin: ivAsin, acos: ivAcos, atan: ivAtan
};

for (const [name, f] of Object.entries(UNARY)) {
  test('high precision truth inside the point enclosure of ' + name, () => {
    for (const [x, truth] of FIXTURES[name]) {
      const r = f(point(Number(x)));
      const t = ratOfDecimal(truth);
      ok(encloses(r, t), name + '(' + x + ') = ' + truth + ' not in [' + r.lo + ', ' + r.hi + ']');
      ok(r.hi - r.lo <= 4e-15 * Math.abs(Number(truth)), name + '(' + x + ') too wide: ' + (r.hi - r.lo));
      eq(r.d, false);
    }
  });
}

test('high precision truth inside pow', () => {
  for (const [a, b, truth] of FIXTURES.pow) {
    const r = ivPow(point(Number(a)), point(Number(b)));
    ok(encloses(r, ratOfDecimal(truth)), 'pow(' + a + ', ' + b + ')');
    ok(r.hi - r.lo <= 3e-14 * Math.abs(Number(truth)) + 1e-300, 'pow(' + a + ', ' + b + ') too wide');
  }
});

test('named constants are enclosed', () => {
  const cases = [
    [ivSqrt(point(2)), '1.41421356237309504880168872420969807856967187537694'],
    [ivExp(point(1)), '2.71828182845904523536028747135266249775724709369995'],
    [ivLn(point(2)), '0.69314718055994530941723212145817656807550013436025'],
    [ivLog10(point(2)), '0.30102999566398119521373889472449302676818988146210'],
    [ivSin(point(1)), '0.84147098480789650665250232163029899962256306079837'],
    [ivCos(point(1)), '0.54030230586813971740093660744297660373231042061792'],
    [ivAtan(point(1)), '0.78539816339744830961566084581987572104929234984377'],
    [ivAsin(point(0.5)), '0.52359877559829887307710723054658381403286156656251'],
    [ivAcos(point(0.5)), '1.04719755119659774615421446109316762806572313312504']
  ];
  for (const [r, t] of cases) ok(encloses(r, ratOfDecimal(t)), t);
});

const DOMAIN = {
  sqrt: [0, 1e6], exp: [-30, 30], ln: [1e-6, 1e6], log: [1e-6, 1e6], sin: [-60, 60], cos: [-60, 60],
  tan: [-1.5, 1.5], asin: [-1, 1], acos: [-1, 1], atan: [-1e3, 1e3]
};
const MATH = { sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan };

for (const [name, f] of Object.entries(UNARY)) {
  test('random interval containment for ' + name, () => {
    const rand = rng(name.length * 131 + name.charCodeAt(1));
    const [dl, dh] = DOMAIN[name];
    for (let i = 0; i < 400; i++) {
      const a = pick(rand, dl, dh), b = pick(rand, dl, dh);
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const r = f(iv(lo, hi));
      if (name === 'tan' && r.lo === -Infinity) continue;
      for (let k = 0; k < 50; k++) {
        const x = pick(rand, lo, hi), y = MATH[name](x);
        ok(r.lo <= y && y <= r.hi, name + '(' + x + ') = ' + y + ' outside [' + r.lo + ', ' + r.hi + '] for [' + lo + ', ' + hi + ']');
      }
    }
  });
}

test('monotone functions use their endpoints', () => {
  const e = ivExp(iv(0, 1));
  ok(e.lo <= 1 && e.lo > 0.9999999999 && e.hi >= Math.E && e.hi < 2.7182818285);
  const s = ivSqrt(iv(4, 9));
  ok(s.lo <= 2 && s.lo > 1.99999999 && s.hi >= 3 && s.hi < 3.00000001);
  const l = ivLn(iv(1, Math.E));
  ok(l.lo <= 0 && l.lo > -1e-14 && l.hi >= 1 && l.hi < 1.0000000001);
  ok(ivExp(iv(-Infinity, 0)).lo === 0);
  eq(ivExp(iv(0, Infinity)).hi, Infinity);
  eq(ivAtan(iv(-Infinity, Infinity)).hi > 1.5707963267, true);
});

test('sine and cosine extrema by quadrant analysis', () => {
  eq(ivSin(iv(0, 2)).hi, 1);
  eq(ivSin(iv(-2, 0)).lo, -1);
  eq(ivSin(point(Math.PI / 2)).hi, 1);
  ok(ivSin(point(1.5)).hi < 1);
  const mono = ivSin(iv(1.7, 2.9));
  ok(mono.hi < 1 && mono.hi >= Math.sin(1.7) && mono.lo <= Math.sin(2.9) && mono.lo > 0);
  eq(ivCos(iv(-1, 1)).hi, 1);
  eq(ivCos(iv(3, 3.3)).lo, -1);
  eq(ivCos(point(Math.PI)).lo, -1);
  const c = ivCos(iv(0.5, 1));
  ok(c.hi < 1 && c.lo > 0.5);
  eq([ivSin(iv(0, 7)).lo, ivSin(iv(0, 7)).hi], [-1, 1]);
  eq([ivCos(iv(1e9, 1e9 + 1)).lo, ivCos(iv(1e9, 1e9 + 1)).hi], [-1, 1]);
  eq([ivSin(iv(-Infinity, 0)).lo, ivSin(iv(-Infinity, 0)).hi], [-1, 1]);
  eq(ivSin(iv(4, 5)).hi < 0, true);
  eq(ivSin(iv(4.6, 4.8)).lo, -1);
  eq(ivSin(iv(100, 100.2)).lo <= Math.sin(100), true);
});

test('tangent poles give the whole line', () => {
  eq(ivTan(iv(1.5, 1.6)), entire(false));
  eq(ivTan(iv(-1.6, -1.5)), entire(false));
  eq(ivTan(iv(0, 4)), entire(false));
  eq(ivTan(point(Math.PI / 2)), entire(false));
  const t = ivTan(iv(-1, 1));
  ok(t.lo < -1.55 && t.hi > 1.55 && t.hi < 1.6);
  ok(ivTan(iv(1.6, 3)).lo === -Infinity ? true : ivTan(iv(1.6, 3)).lo < -30);
});

test('domain doubt', () => {
  eq(ivSqrt(iv(-1, 4)).d, true);
  eq(ivSqrt(iv(-1, 4)).lo, 0);
  ok(ivSqrt(iv(-1, 4)).hi >= 2);
  eq(ivSqrt(iv(0, 4)).d, false);
  eq(ivSqrt(iv(-5, -1)), entire(true));
  eq(ivLn(iv(0, 1)).d, true);
  eq(ivLn(iv(0, 1)).lo, -Infinity);
  eq(ivLn(iv(-1, 0)), entire(true));
  eq(ivLn(iv(1, 2)).d, false);
  eq(ivLog10(iv(-1, 100)).d, true);
  eq(ivAsin(iv(0.5, 2)).d, true);
  ok(ivAsin(iv(0.5, 2)).hi > 1.57);
  eq(ivAsin(iv(2, 3)), entire(true));
  eq(ivAcos(iv(-2, 0.5)).d, true);
  eq(ivAcos(iv(-3, -2)), entire(true));
  eq(ivAcos(iv(-1, 1)).d, false);
  const flagged = iv(1, 2, true);
  eq(ivAdd(flagged, point(1)).d, true);
  eq(ivMul(point(1), flagged).d, true);
  eq(ivNeg(flagged).d, true);
  eq(ivSin(flagged).d, true);
  eq(ivDiv(flagged, point(2)).d, true);
  eq(ivPow(flagged, point(2)).d, true);
  eq(ivPow(point(2), flagged).d, true);
  eq(ivAbs(flagged).d, true);
  eq(hull(flagged, point(0)).d, true);
  eq(ivMin(flagged, point(0)).d, true);
});

test('doubt propagates from either operand of every binary operation', () => {
  const flagged = iv(1, 2, true), clear = iv(3, 4);
  for (const [name, op] of [['add', ivAdd], ['sub', ivSub], ['mul', ivMul], ['div', ivDiv], ['min', ivMin], ['max', ivMax], ['hull', hull], ['pow', ivPow]]) {
    eq(op(flagged, clear).d, true, name + ' left');
    eq(op(clear, flagged).d, true, name + ' right');
    eq(op(clear, clear).d, false, name + ' none');
  }
  eq(intersect(flagged, iv(0, 5)).d, true);
  eq(intersect(iv(0, 5), flagged).d, true);
});

test('integer powers', () => {
  const sq = ivPowInt(iv(-3, 2), 2);
  eq(sq.lo, 0);
  ok(sq.hi >= 9 && sq.hi < 9.000000001);
  const cube = ivPowInt(iv(-3, 2), 3);
  ok(cube.lo <= -27 && cube.lo > -27.0000001 && cube.hi >= 8);
  const neg = ivPowInt(iv(-2, -1), 3);
  ok(neg.lo <= -8 && neg.hi >= -1);
  const evenNeg = ivPowInt(iv(-3, -2), 2);
  ok(evenNeg.lo <= 4 && evenNeg.lo > 3.999999 && evenNeg.hi >= 9);
  const fourth = ivPowInt(iv(-2, 1), 4);
  eq(fourth.lo, 0);
  ok(fourth.hi >= 16);
  eq(ivPowInt(iv(-2, 3), 0), iv(1, 1));
  const x = iv(1, 2);
  eq(ivPowInt(x, 1), x);
  const inv = ivPowInt(iv(2, 4), -2);
  ok(inv.lo <= 1 / 16 && inv.hi >= 0.25);
  eq(ivPowInt(iv(-1, 1), -2), entire(false));
  eq(ivPow(iv(-2, 3), point(2)).lo, 0);
  const squareTight = ivPowInt(iv(1.5, 1.5), 2);
  ok(squareTight.hi - squareTight.lo < 1e-15);
});

test('real powers', () => {
  const r = ivPow(point(2), point(0.5));
  ok(encloses(r, ratOfDecimal('1.41421356237309504880168872420969807856967187537694')));
  const w = ivPow(iv(2, 3), iv(-1, 2));
  ok(w.lo <= 1 / 3 && w.hi >= 9);
  eq(ivPow(iv(-2, 1), point(0.5)), entire(true));
  eq(ivPow(iv(-2, 1), iv(0.5, 1.5)), entire(true));
  const z = ivPow(iv(0, 4), point(0.5));
  eq(z.lo, 0);
  ok(z.hi >= 2);
  eq(z.d, false);
  eq(ivPow(iv(0, 4), point(-0.5)), entire(true));
  const huge = ivPow(point(10), point(400));
  eq(huge.hi, Infinity);
  const sat = ivPow(iv(0.1, 0.9), iv(-2, 2));
  ok(sat.lo <= 0.01 && sat.lo > 0.0099999 && sat.hi >= 100 && sat.hi < 100.00001);
});

test('utilities', () => {
  eq(width(iv(1, 4)), 3);
  eq(mid(iv(1, 4)), 2.5);
  eq(mid(entire()), 0);
  eq(mid(iv(-Infinity, 3)), 3);
  eq(mid(iv(3, Infinity)), 3);
  eq(mid(iv(-Number.MAX_VALUE, Number.MAX_VALUE)), 0);
  ok(contains(iv(1, 2), 1) && contains(iv(1, 2), 2) && !contains(iv(1, 2), 2.0000001));
  ok(containsZero(iv(-1, 0)) && containsZero(iv(0, 0)) && !containsZero(iv(1, 2)));
  eq(hull(iv(1, 2), iv(5, 6)), iv(1, 6));
  eq(intersect(iv(1, 5), iv(3, 9)), iv(3, 5));
  eq(intersect(iv(1, 2), iv(3, 4)), null);
  eq(intersect(iv(1, 2), iv(2, 4)), iv(2, 2));
  ok(interior(iv(2, 3), iv(1, 4)));
  ok(!interior(iv(1, 3), iv(1, 4)));
  ok(!interior(iv(2, 4), iv(1, 4)));
  const [l, r] = bisect(iv(0, 10));
  eq(l, iv(0, 5));
  eq(r, iv(5, 10));
  eq(bisect(iv(1, 2, true))[0].d, true);
});
