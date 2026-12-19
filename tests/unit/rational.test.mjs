import { test, eq, ok, throws } from '../lib/t.mjs';
import { Q, bitLength } from '../../src/engine/num/rational.js';
import { Budget, withBudget } from '../../src/engine/budget.js';

const q = (n, d = 1n) => Q.ratio(BigInt(n), BigInt(d));
const show = Q.toString;

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);
const fromBits = b => {
  u64[0] = b;
  return f64[0];
};

const pow2 = e => (e >= 0 ? q(2n ** BigInt(e)) : q(1n, 2n ** BigInt(-e)));
const MAX = Number.MAX_VALUE;
const TINY = 5e-324;

test('bitLength: powers of two, neighbours, zero and signs', () => {
  eq(bitLength(0n), 0);
  eq(bitLength(1n), 1);
  eq(bitLength(2n), 2);
  eq(bitLength(3n), 2);
  eq(bitLength(255n), 8);
  eq(bitLength(256n), 9);
  eq(bitLength(-256n), 9);
  for (const k of [15, 16, 17, 31, 32, 33, 63, 64, 65, 127, 128, 1000, 4096]) {
    eq(bitLength(2n ** BigInt(k)), k + 1);
    eq(bitLength(2n ** BigInt(k) - 1n), k);
  }
});

test('from: numbers, bigints and strings', () => {
  eq(Q.from(5), { n: 5n, d: 1n });
  eq(Q.from(-7), { n: -7n, d: 1n });
  eq(Q.from(0), { n: 0n, d: 1n });
  eq(Q.from(-0), { n: 0n, d: 1n });
  eq(Q.from(12345678901234567890n), { n: 12345678901234567890n, d: 1n });
  eq(Q.from('42'), { n: 42n, d: 1n });
  eq(Q.from('-42'), { n: -42n, d: 1n });
  eq(Q.from('+42'), { n: 42n, d: 1n });
  eq(Q.from('6/4'), { n: 3n, d: 2n });
  eq(Q.from('-6/4'), { n: -3n, d: 2n });
  eq(Q.from('0/9'), { n: 0n, d: 1n });
});

test('from: refuses what is not an integer or a fraction', () => {
  throws(() => Q.from(1.5), /safe integer/);
  throws(() => Q.from(2 ** 53), /safe integer/);
  throws(() => Q.from(NaN), /safe integer/);
  throws(() => Q.from('1.5'), /fraction/);
  throws(() => Q.from(''), /fraction/);
  throws(() => Q.from('1/-2'), /fraction/);
  throws(() => Q.from(' 1'), /fraction/);
  throws(() => Q.from('3/0'), /zero denominator/);
  throws(() => Q.from(null), /cannot make/);
  throws(() => Q.from({}), /cannot make/);
});

test('fromDecimal: contract examples', () => {
  eq(Q.fromDecimal('4.50'), { n: 9n, d: 2n });
  eq(Q.fromDecimal('1e-3'), { n: 1n, d: 1000n });
  eq(show(Q.fromDecimal('6.5')), '13/2');
});

test('fromDecimal: signs, leading and trailing points, exponents, zeros', () => {
  eq(show(Q.fromDecimal('-2.5')), '-5/2');
  eq(show(Q.fromDecimal('+2.5')), '5/2');
  eq(show(Q.fromDecimal('.5')), '1/2');
  eq(show(Q.fromDecimal('5.')), '5');
  eq(show(Q.fromDecimal('1.5E+2')), '150');
  eq(show(Q.fromDecimal('15e-1')), '3/2');
  eq(show(Q.fromDecimal('007')), '7');
  eq(show(Q.fromDecimal('0.000')), '0');
  eq(Q.fromDecimal('-0.0'), { n: 0n, d: 1n });
  eq(show(Q.fromDecimal('1e3')), '1000');
  eq(show(Q.fromDecimal('0.001e3')), '1');
  eq(show(Q.fromDecimal('123456789012345678901234567890.5')), '246913578024691357802469135781/2');
});

test('fromDecimal: refuses malformed text and absurd exponents', () => {
  for (const bad of ['', '.', '-', 'e5', '1e', '1e+', '1.2.3', '--1', '1 ', ' 1', '1,5', 'abc', '0x10', '1/2', 'Infinity', 'NaN', '.e3']) throws(() => Q.fromDecimal(bad), /decimal/, bad);
  throws(() => Q.fromDecimal('1e4097'), /exponent/);
  throws(() => Q.fromDecimal('1e-4097'), /exponent/);
  throws(() => Q.fromDecimal(5), /decimal/);
  ok(Q.fromDecimal('1e4096').n > 0n);
  ok(Q.fromDecimal('1e-4096').d > 0n);
});

test('fromDouble: exact binary values', () => {
  eq(show(Q.fromDouble(0.5)), '1/2');
  eq(show(Q.fromDouble(-0.75)), '-3/4');
  eq(show(Q.fromDouble(3)), '3');
  eq(show(Q.fromDouble(0.1)), '3602879701896397/36028797018963968');
  eq(show(Q.fromDouble(0.2)), '3602879701896397/18014398509481984');
  eq(Q.fromDouble(0), { n: 0n, d: 1n });
  eq(Q.fromDouble(-0), { n: 0n, d: 1n });
  eq(Q.fromDouble(TINY), { n: 1n, d: 2n ** 1074n });
  eq(Q.fromDouble(-TINY), { n: -1n, d: 2n ** 1074n });
  eq(Q.fromDouble(2.2250738585072014e-308), { n: 1n, d: 2n ** 1022n });
  eq(Q.fromDouble(MAX), { n: (2n ** 53n - 1n) * 2n ** 971n, d: 1n });
  eq(Q.fromDouble(2 ** 53), { n: 2n ** 53n, d: 1n });
});

test('fromDouble: refuses non-finite and non-number input', () => {
  throws(() => Q.fromDouble(Infinity), /finite/);
  throws(() => Q.fromDouble(-Infinity), /finite/);
  throws(() => Q.fromDouble(NaN), /finite/);
  throws(() => Q.fromDouble('1'), /finite/);
  throws(() => Q.fromDouble(1n), /finite/);
});

test('ratio: reduces, moves the sign to the numerator, zero is 0/1', () => {
  eq(Q.ratio(6n, -4n), { n: -3n, d: 2n });
  eq(Q.ratio(-6n, -4n), { n: 3n, d: 2n });
  eq(Q.ratio(0n, -7n), { n: 0n, d: 1n });
  eq(Q.ratio(5n, 1n), { n: 5n, d: 1n });
  throws(() => Q.ratio(1n, 0n), /zero denominator/);
});

test('add and sub: small exact cases', () => {
  eq(show(Q.add(q(1, 3), q(1, 6))), '1/2');
  eq(show(Q.add(q(1, 2), q(1, 2))), '1');
  eq(show(Q.add(q(1, 2), q(-1, 2))), '0');
  eq(Q.add(q(1, 2), q(-1, 2)), { n: 0n, d: 1n });
  eq(Q.add(q(3), q(-3)), { n: 0n, d: 1n });
  eq(show(Q.add(q(1, 4), q(1, 6))), '5/12');
  eq(show(Q.add(q(5, 6), q(7, 10))), '23/15');
  eq(show(Q.add(q(5, 6), q(1, 6))), '1');
  eq(show(Q.add(q(0), q(5, 7))), '5/7');
  eq(show(Q.add(q(5, 7), q(0))), '5/7');
  eq(show(Q.sub(q(1, 2), q(1, 3))), '1/6');
  eq(show(Q.sub(q(1, 3), q(1, 2))), '-1/6');
  eq(Q.sub(q(7, 9), q(7, 9)), { n: 0n, d: 1n });
});

test('add: denominators sharing a factor keep the sum reduced', () => {
  eq(show(Q.add(q(1, 12), q(1, 18))), '5/36');
  eq(show(Q.add(q(1, 6), q(1, 10))), '4/15');
  eq(show(Q.add(q(7, 12), q(5, 12))), '1');
  eq(show(Q.add(q(5, 12), q(1, 12))), '1/2');
  eq(show(Q.add(q(1, 4), q(3, 4))), '1');
  eq(show(Q.add(q(1, 8), q(1, 24))), '1/6');
});

test('mul and div: small exact cases and zero handling', () => {
  eq(show(Q.mul(q(2, 3), q(3, 4))), '1/2');
  eq(show(Q.mul(q(-2, 3), q(3, 4))), '-1/2');
  eq(show(Q.mul(q(-2, 3), q(-3, 4))), '1/2');
  eq(Q.mul(q(0), q(5, 7)), { n: 0n, d: 1n });
  eq(Q.mul(q(5, 7), q(0, 3)), { n: 0n, d: 1n });
  eq(Q.mul(q(0, 9), q(0, 4)), { n: 0n, d: 1n });
  eq(show(Q.div(q(1, 2), q(1, 4))), '2');
  eq(show(Q.div(q(1, 2), q(-1, 4))), '-2');
  eq(show(Q.div(q(-3), q(-9))), '1/3');
  eq(Q.div(q(0), q(5, 3)), { n: 0n, d: 1n });
  throws(() => Q.div(q(1), q(0)), /division by zero/);
  throws(() => Q.div(q(0), q(0)), /division by zero/);
});

test('mul: cross reduction gives a reduced result', () => {
  eq(show(Q.mul(q(10, 21), q(14, 15))), '4/9');
  eq(show(Q.mul(q(6, 35), q(35, 6))), '1');
  eq(show(Q.mul(q(2 ** 40, 3), q(3, 2 ** 40))), '1');
});

test('neg, abs, sign, isZero, isInt', () => {
  eq(Q.neg(q(3, 4)), { n: -3n, d: 4n });
  eq(Q.neg(q(0)), { n: 0n, d: 1n });
  eq(show(Q.abs(q(-3, 4))), '3/4');
  eq(show(Q.abs(q(3, 4))), '3/4');
  eq([Q.sign(q(-1, 9)), Q.sign(q(0)), Q.sign(q(1, 9))], [-1, 0, 1]);
  eq([Q.isZero(q(0)), Q.isZero(q(1, 99))], [true, false]);
  eq([Q.isInt(q(4)), Q.isInt(q(8, 2)), Q.isInt(q(1, 2)), Q.isInt(q(0))], [true, true, false, true]);
});

test('cmp: orders by value, with equal and unequal denominators', () => {
  eq(Q.cmp(q(1, 3), q(1, 2)), -1);
  eq(Q.cmp(q(1, 2), q(1, 3)), 1);
  eq(Q.cmp(q(2, 4), q(1, 2)), 0);
  eq(Q.cmp(q(3, 7), q(5, 7)), -1);
  eq(Q.cmp(q(-3, 7), q(-5, 7)), 1);
  eq(Q.cmp(q(-1, 2), q(1, 3)), -1);
  eq(Q.cmp(q(0), q(0)), 0);
  eq(Q.cmp(q(10n ** 30n + 1n, 10n ** 30n), q(1)), 1);
});

test('toString: integers plain, fractions as p/q, negative sign on top', () => {
  eq(show(q(5)), '5');
  eq(show(q(-5)), '-5');
  eq(show(q(0)), '0');
  eq(show(q(1, 3)), '1/3');
  eq(show(q(1, -3)), '-1/3');
  eq(Q.from(show(q(-22, 7))), q(-22, 7));
});

test('bits: numerator and denominator bit lengths added, zero counts the denominator', () => {
  eq(Q.bits(q(0)), 1);
  eq(Q.bits(q(1)), 2);
  eq(Q.bits(q(255, 2)), 8 + 2);
  eq(Q.bits(q(-255, 2)), 8 + 2);
  eq(Q.bits(Q.ratio(2n ** 100n + 1n, 3n)), 101 + 2);
});

test('toNumber: easy values', () => {
  eq(Q.toNumber(q(0)), 0);
  ok(Object.is(Q.toNumber(q(0)), 0));
  eq(Q.toNumber(q(1)), 1);
  eq(Q.toNumber(q(-1)), -1);
  eq(Q.toNumber(q(1, 2)), 0.5);
  eq(Q.toNumber(q(1, 10)), 0.1);
  eq(Q.toNumber(q(1, 3)), 1 / 3);
  eq(Q.toNumber(q(2, 3)), 2 / 3);
  eq(Q.toNumber(q(-22, 7)), -22 / 7);
  eq(Q.toNumber(q(123456789, 1000)), 123456.789);
  eq(Q.toNumber(q(2n ** 100n)), 2 ** 100);
});

test('toNumber: ties go to even, just above a tie goes up, just below goes down', () => {
  const one = q(1);
  const half = pow2(-53);
  eq(Q.toNumber(Q.add(one, half)), 1);
  eq(Q.toNumber(Q.add(Q.add(one, half), pow2(-200))), 1 + 2 ** -52);
  eq(Q.toNumber(Q.sub(Q.add(one, half), pow2(-200))), 1);
  eq(Q.toNumber(Q.add(one, Q.mul(q(3), half))), 1 + 2 ** -51);
  eq(Q.toNumber(Q.add(one, Q.mul(q(5), half))), 1 + 2 ** -51);
  eq(Q.toNumber(q(2n ** 53n + 1n)), 2 ** 53);
  eq(Q.toNumber(q(2n ** 53n + 3n)), 2 ** 53 + 4);
  eq(Q.toNumber(q(2n ** 53n + 2n)), 2 ** 53 + 2);
  eq(Q.toNumber(q(-(2n ** 53n + 1n))), -(2 ** 53));
  eq(Q.toNumber(q(2n ** 54n + 2n)), 2 ** 54);
  eq(Q.toNumber(q(2n ** 54n + 6n)), 2 ** 54 + 8);
  eq(Q.toNumber(q(2n ** 54n + 3n)), 2 ** 54 + 4);
});

test('toNumber: subnormal results round once, ties to even', () => {
  eq(Q.toNumber(pow2(-1074)), TINY);
  eq(Q.toNumber(pow2(-1075)), 0);
  ok(Object.is(Q.toNumber(Q.neg(pow2(-1075))), -0));
  eq(Q.toNumber(Q.add(pow2(-1075), pow2(-1200))), TINY);
  eq(Q.toNumber(Q.mul(q(3), pow2(-1075))), 2 * TINY);
  eq(Q.toNumber(Q.mul(q(5), pow2(-1075))), 2 * TINY);
  eq(Q.toNumber(Q.mul(q(7), pow2(-1075))), 4 * TINY);
  eq(Q.toNumber(pow2(-1076)), 0);
  eq(Q.toNumber(pow2(-5000)), 0);
  eq(Q.toNumber(pow2(-1022)), 2.2250738585072014e-308);
  eq(Q.toNumber(Q.sub(pow2(-1022), pow2(-1074))), 2.225073858507201e-308);
  eq(Q.toNumber(Q.sub(pow2(-1022), pow2(-1075))), 2.2250738585072014e-308);
  eq(Q.toNumber(Q.sub(pow2(-1022), Q.add(pow2(-1075), pow2(-1500)))), 2.225073858507201e-308);
});

test('toNumber: the overflow boundary', () => {
  eq(Q.toNumber(Q.fromDouble(MAX)), MAX);
  const mid = Q.sub(pow2(1024), pow2(970));
  eq(Q.toNumber(mid), Infinity);
  eq(Q.toNumber(Q.sub(mid, q(1))), MAX);
  eq(Q.toNumber(Q.neg(mid)), -Infinity);
  eq(Q.toNumber(pow2(1024)), Infinity);
  eq(Q.toNumber(pow2(5000)), Infinity);
  eq(Q.toNumber(pow2(1023)), 2 ** 1023);
});

test('toNumber: huge numerators and denominators with a modest ratio', () => {
  eq(Q.toNumber(Q.ratio(10n ** 400n, 10n ** 399n)), 10);
  eq(Q.toNumber(Q.ratio(10n ** 400n + 1n, 10n ** 400n)), 1);
  eq(Q.toNumber(Q.ratio(3n * 10n ** 500n, 7n * 10n ** 500n)), 3 / 7);
  eq(Q.toNumber(Q.ratio(1n, 10n ** 300n)), 1e-300);
  eq(Q.toNumber(Q.ratio(10n ** 300n, 1n)), 1e300);
});

test('toNumber and fromDouble round-trip every kind of double', () => {
  const samples = [1, -1, 0.1, 1 / 3, Math.PI, Math.E, MAX, -MAX, TINY, -TINY, 2.2250738585072014e-308, 2.225073858507201e-308, 2 ** 53, 2 ** 53 + 2, 1 + 2 ** -52, 123456789.123456789, 1e-300, 1e300, 5e-324 * 3, fromBits(0x000fffffffffffffn), fromBits(0x0010000000000000n), fromBits(0x7fefffffffffffffn)];
  for (const x of samples) eq(Q.toNumber(Q.fromDouble(x)), x, String(x));
});

test('operations charge the active budget with the operand bit lengths', () => {
  const b = new Budget(Infinity);
  const x = q(255, 7);
  const y = q(1, 3);
  const cost = Q.bits(x) + Q.bits(y);
  withBudget(b, () => Q.add(x, y));
  eq(b.work, cost);
  withBudget(b, () => Q.mul(x, y));
  eq(b.work, 2 * cost);
  withBudget(b, () => Q.sub(x, y));
  eq(b.work, 3 * cost);
  withBudget(b, () => Q.div(x, y));
  eq(b.work, 4 * cost);
});

test('operations outside a budget cost nothing and do not fail', () => {
  eq(show(Q.add(q(1, 3), q(1, 6))), '1/2');
});

test('operations do not modify their inputs', () => {
  const a = q(6, 4);
  const b = q(-9, 12);
  const a0 = { ...a };
  const b0 = { ...b };
  Q.add(a, b);
  Q.sub(a, b);
  Q.mul(a, b);
  Q.div(a, b);
  Q.neg(a);
  Q.abs(b);
  eq(a, a0);
  eq(b, b0);
});

test('bitLength: the float shortcut and the hex path agree on every neighbour of 2^k, both signs, past the 2^53 switch', () => {
  const slow = x => { const m = x < 0n ? -x : x; if (m === 0n) return 0; const hex = m.toString(16); return (hex.length - 1) * 4 + (32 - Math.clz32(parseInt(hex[0], 16))); };
  for (let k = 0; k <= 70; k++) for (const d of [-2n, -1n, 0n, 1n, 2n]) {
    const v = (1n << BigInt(k)) + d;
    eq(bitLength(v), slow(v), 'k ' + k + ' d ' + d);
    eq(bitLength(-v), slow(v), 'k ' + k + ' d ' + d + ' negative');
  }
  eq(bitLength((1n << 53n) - 1n), 53);
  eq(bitLength(1n << 53n), 54);
  eq(bitLength((1n << 32n) - 1n), 32);
  eq(bitLength(1n << 32n), 33);
});
