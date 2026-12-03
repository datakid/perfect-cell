import { test, eq, ok, throws } from '../lib/t.mjs';
import { evaluate, toDecimal, fromDecimal, toNumber, value, pi, exp, ln, sqrt, sin, cos, asin, acos, atan, tan, pow } from '../reference/hp.mjs';

const D = (v, n = 60) => toDecimal(v, n);
const WORK = 84n;
const ONE = 10n ** WORK;

const atanInverse = n => {
  const big = BigInt(n), sq = big * big;
  let term = ONE / big, sum = term, k = 1n;
  for (;;) {
    term /= sq;
    const t = term / (2n * k + 1n);
    if (t === 0n) break;
    sum += k % 2n === 1n ? -t : t;
    k++;
  }
  return sum;
};

const euler = () => {
  let term = ONE, sum = ONE;
  for (let k = 1n; term !== 0n; k++) {
    term /= k;
    sum += term;
  }
  return sum;
};

const closeTo = (a, b, digits = 55) => {
  const d = a > b ? a - b : b - a;
  return d <= 10n ** (WORK - BigInt(digits));
};

test('hp: leading digits of well-known constants', () => {
  eq(D(sqrt(fromDecimal('2')), 30), '1.414213562373095048801688724210');
  eq(D(pi(), 30), '3.141592653589793238462643383280');
  eq(D(exp(fromDecimal('1')), 30), '2.718281828459045235360287471353');
  eq(D(ln(fromDecimal('2')), 30), '0.693147180559945309417232121458');
});

test('hp: pi matches an independent Takano formula to 60 digits', () => {
  const takano = 24n * atanInverse(8) + 8n * atanInverse(57) + 4n * atanInverse(239);
  eq(D(pi()), D(takano));
});

test('hp: e matches the factorial series to 60 digits', () => {
  eq(D(exp(fromDecimal('1'))), D(euler()));
  eq(D(evaluate('e')), D(euler()));
});

test('hp: exp and ln are inverse to 55 digits', () => {
  for (const s of ['0.5', '1', '2', '5', '10', '123.456', '0.001']) {
    ok(closeTo(exp(ln(fromDecimal(s))), fromDecimal(s)), 'exp(ln(' + s + '))');
  }
  for (const s of ['-3', '-0.25', '0', '0.25', '3', '12.5']) {
    ok(closeTo(ln(exp(fromDecimal(s))), fromDecimal(s)), 'ln(exp(' + s + '))');
  }
});

test('hp: sqrt squares back to its argument', () => {
  for (const s of ['2', '3', '10', '0.5', '12345.6789']) {
    const r = sqrt(fromDecimal(s));
    ok(closeTo((r * r) / ONE, fromDecimal(s), 56), 'sqrt(' + s + ')');
  }
  throws(() => sqrt(fromDecimal('-1')), /negative/);
});

test('hp: sin and cos satisfy the Pythagorean identity and known values', () => {
  for (const s of ['0.1', '1', '2', '3', '-4', '10', '100']) {
    const x = fromDecimal(s), a = sin(x), b = cos(x);
    ok(closeTo((a * a + b * b) / ONE, ONE, 55), 'sin^2+cos^2 at ' + s);
  }
  eq(D(sin(pi() / 6n), 40), '0.5000000000000000000000000000000000000000');
  eq(D(cos(pi() / 3n), 40), '0.5000000000000000000000000000000000000000');
  eq(D(sin(fromDecimal('1')), 30), '0.841470984807896506652502321630');
});

test('hp: inverse trigonometric functions round-trip and hit exact angles', () => {
  for (const s of ['0.1', '0.5', '0.9', '-0.7']) ok(closeTo(sin(asin(fromDecimal(s))), fromDecimal(s)), 'sin(asin(' + s + '))');
  for (const s of ['-1.2', '0.3', '2', '50']) ok(closeTo(tan(atan(fromDecimal(s))), fromDecimal(s), 52), 'tan(atan(' + s + '))');
  eq(D(asin(fromDecimal('0.5')), 50), D(pi() / 6n, 50));
  eq(D(atan(fromDecimal('1')), 50), D(pi() / 4n, 50));
  eq(D(asin(fromDecimal('1')), 50), D(pi() / 2n, 50));
  eq(D(acos(fromDecimal('0')), 50), D(pi() / 2n, 50));
  throws(() => asin(fromDecimal('1.5')), /range/);
});

test('hp: pow handles integer, negative and fractional exponents', () => {
  eq(D(pow(fromDecimal('2'), fromDecimal('10')), 10), '1024.0000000000');
  eq(D(pow(fromDecimal('2'), fromDecimal('-3')), 10), '0.1250000000');
  eq(D(pow(fromDecimal('-2'), fromDecimal('3')), 10), '-8.0000000000');
  ok(closeTo(pow(fromDecimal('2'), fromDecimal('0.5')), sqrt(fromDecimal('2')), 55));
  throws(() => pow(fromDecimal('-2'), fromDecimal('0.5')), /non-positive/);
});

test('hp: expression parser follows ordinary precedence', () => {
  eq(D(evaluate('2+3*4'), 6), '14.000000');
  eq(D(evaluate('-2^2'), 6), '-4.000000');
  eq(D(evaluate('2^3^2'), 6), '512.000000');
  eq(D(evaluate('2^-3'), 6), '0.125000');
  eq(D(evaluate('(1+2)*(3+4)/7'), 6), '3.000000');
  eq(D(evaluate('10 - 4 - 3'), 6), '3.000000');
  eq(D(evaluate('1e3 + .5'), 6), '1000.500000');
  eq(D(evaluate('SQRT(16)'), 6), '4.000000');
  throws(() => evaluate('2 +'), /unexpected end/);
  throws(() => evaluate('foo(1)'), /unknown function/);
  throws(() => evaluate('bar'), /unknown name/);
  throws(() => evaluate('1 2'), /trailing/);
  throws(() => evaluate('1/0'), /division by zero/);
});

test('hp: decimal conversion round-trips and reads exponents', () => {
  eq(D(fromDecimal('1.5e-3'), 6), '0.001500');
  eq(D(fromDecimal('-0.25'), 6), '-0.250000');
  eq(D(fromDecimal('7.'), 6), '7.000000');
  eq(toNumber(fromDecimal('0.1')), 0.1);
  throws(() => fromDecimal('abc'), /bad number/);
  throws(() => fromDecimal(''), /bad number/);
});

test('hp: the loan formula of the seed corpus', () => {
  const v = value('1500*(1-(1+0.065/12)^(-360))/(0.065/12)');
  ok(Math.abs(v - 237316.2293056102) < 1e-6, 'loan value ' + v);
});
