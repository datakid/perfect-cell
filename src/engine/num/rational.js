import { charge, metering } from '../budget.js';

const ZERO = 0n;
const ONE = 1n;
const TEN = 10n;
const MAX_DECIMAL_EXPONENT = 4096;
const MIN_EXPONENT = -1022;
const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/;
const FRACTION = /^([+-]?\d+)(?:\/(\d+))?$/;

const f64 = new Float64Array(1);
const u64 = new BigUint64Array(f64.buffer);

const abs = x => (x < ZERO ? -x : x);

const TWO32 = 4294967296;
const SAFE = 9007199254740992n;

export function bitLength(x) {
  const m = abs(x);
  if (m === ZERO) return 0;
  if (m < SAFE) {
    const v = Number(m);
    const hi = Math.floor(v / TWO32);
    return hi > 0 ? 64 - Math.clz32(hi) : 32 - Math.clz32(v);
  }
  const hex = m.toString(16);
  return (hex.length - 1) * 4 + (32 - Math.clz32(parseInt(hex[0], 16)));
}

function gcd(a, b) {
  let x = abs(a);
  let y = abs(b);
  while (y !== ZERO && (x >= SAFE || y >= SAFE)) {
    const t = x % y;
    x = y;
    y = t;
  }
  if (y === ZERO) return x;
  let p = Number(x);
  let q = Number(y);
  while (q !== 0) {
    const t = p % q;
    p = q;
    q = t;
  }
  return BigInt(p);
}

function zero() {
  return { n: ZERO, d: ONE };
}

function ratio(n, d) {
  if (d === ZERO) throw new RangeError('zero denominator');
  if (d < ZERO) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  return g === ONE ? { n, d } : { n: n / g, d: d / g };
}

function bits(q) {
  return bitLength(q.n) + bitLength(q.d);
}

function meter(a, b) {
  if (metering()) charge(bits(a) + bits(b));
}

function pow2(e) {
  u64[0] = BigInt(e + 1023) << 52n;
  return f64[0];
}

function scale(m, e) {
  let r = m;
  while (e > 1000) {
    r *= pow2(1000);
    e -= 1000;
  }
  while (e < -1000) {
    r *= pow2(-1000);
    e += 1000;
  }
  return r * pow2(e);
}

function from(v) {
  if (typeof v === 'bigint') return { n: v, d: ONE };
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new RangeError('not a safe integer: ' + v);
    return { n: BigInt(v), d: ONE };
  }
  if (typeof v === 'string') {
    const m = FRACTION.exec(v);
    if (!m) throw new SyntaxError('not an integer or a fraction: ' + v);
    return ratio(BigInt(m[1]), m[2] === undefined ? ONE : BigInt(m[2]));
  }
  throw new TypeError('cannot make a rational from ' + typeof v);
}

function fromDecimal(s) {
  const m = typeof s === 'string' ? DECIMAL.exec(s) : null;
  const whole = m ? m[2] : '';
  const fraction = m && m[3] !== undefined ? m[3] : '';
  if (!m || whole.length + fraction.length === 0) throw new SyntaxError('not a decimal number: ' + s);
  const exponent = m[4] === undefined ? 0 : parseInt(m[4], 10);
  if (Math.abs(exponent) > MAX_DECIMAL_EXPONENT) throw new RangeError('decimal exponent out of range: ' + s);
  const digits = BigInt(whole + fraction);
  const n = m[1] === '-' ? -digits : digits;
  const power = exponent - fraction.length;
  return ratio(n * TEN ** BigInt(Math.max(power, 0)), TEN ** BigInt(Math.max(-power, 0)));
}

function fromDouble(x) {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new RangeError('not a finite number: ' + x);
  if (x === 0) return zero();
  f64[0] = x;
  const word = u64[0];
  const exponent = Number((word >> 52n) & 0x7ffn);
  const fraction = word & 0xfffffffffffffn;
  const mantissa = exponent === 0 ? fraction : fraction | (ONE << 52n);
  const e = (exponent === 0 ? 1 : exponent) - 1075;
  const n = word >> 63n ? -mantissa : mantissa;
  return e >= 0 ? { n: n << BigInt(e), d: ONE } : ratio(n, ONE << BigInt(-e));
}

function add(a, b) {
  meter(a, b);
  if (a.n === ZERO) return b;
  if (b.n === ZERO) return a;
  const g = gcd(a.d, b.d);
  if (g === ONE) return { n: a.n * b.d + b.n * a.d, d: a.d * b.d };
  const bd = b.d / g;
  const t = a.n * bd + b.n * (a.d / g);
  const h = gcd(t, g);
  return { n: t / h, d: a.d / h * bd };
}

function neg(a) {
  return { n: -a.n, d: a.d };
}

function sub(a, b) {
  return add(a, neg(b));
}

function mul(a, b) {
  meter(a, b);
  if (a.n === ZERO || b.n === ZERO) return zero();
  const g1 = gcd(a.n, b.d);
  const g2 = gcd(b.n, a.d);
  return { n: a.n / g1 * (b.n / g2), d: a.d / g2 * (b.d / g1) };
}

function div(a, b) {
  if (b.n === ZERO) throw new RangeError('division by zero');
  return mul(a, b.n < ZERO ? { n: -b.d, d: -b.n } : { n: b.d, d: b.n });
}

function cmp(a, b) {
  const x = a.d === b.d ? a.n : a.n * b.d;
  const y = a.d === b.d ? b.n : b.n * a.d;
  return x < y ? -1 : x > y ? 1 : 0;
}

function sign(a) {
  return a.n < ZERO ? -1 : a.n > ZERO ? 1 : 0;
}

function toNumber(q) {
  if (q.n === ZERO) return 0;
  const negative = q.n < ZERO;
  const a = negative ? -q.n : q.n;
  const shift = 54 - (bitLength(a) - bitLength(q.d));
  const num = shift >= 0 ? a << BigInt(shift) : a;
  const den = shift >= 0 ? q.d : q.d << BigInt(-shift);
  const quotient = num / den;
  const sticky = num % den !== ZERO;
  const top = bitLength(quotient);
  const e = top - 1 - shift;
  const keep = e >= MIN_EXPONENT ? 53 : 53 - (MIN_EXPONENT - e);
  if (keep < 0) return negative ? -0 : 0;
  const drop = top - keep;
  let mantissa = quotient >> BigInt(drop);
  const rest = quotient & ((ONE << BigInt(drop)) - ONE);
  const half = ONE << BigInt(drop - 1);
  if (rest > half || (rest === half && (sticky || (mantissa & ONE) === ONE))) mantissa += ONE;
  const value = scale(Number(mantissa), drop - shift);
  return negative ? -value : value;
}

export const gcdBig = gcd;

const scaledVectors = new WeakMap();

function scaledVector(x) {
  const hit = scaledVectors.get(x);
  if (hit && hit.items.length === x.length && hit.items.every((v, j) => v === x[j])) return hit;
  let D = 1n;
  for (const v of x) if (v.n !== 0n && D % v.d !== 0n) D = (D / gcd(D, v.d)) * v.d;
  const scaled = { items: x.slice(), D, X: x.map(v => (v.n === 0n ? 0n : v.n * (D / v.d))) };
  scaledVectors.set(x, scaled);
  return scaled;
}

function dot(a, x) {
  const { D, X } = scaledVector(x);
  let L = 1n;
  let any = false;
  for (let j = 0; j < a.length; j++) {
    const v = a[j];
    if (v.n === 0n || X[j] === 0n) continue;
    any = true;
    if (L % v.d !== 0n) L = (L / gcd(L, v.d)) * v.d;
  }
  if (!any) return ratio(0n, 1n);
  let sum = 0n;
  for (let j = 0; j < a.length; j++) {
    const v = a[j];
    if (v.n !== 0n && X[j] !== 0n) sum += v.n * (L / v.d) * X[j];
  }
  return ratio(sum, L * D);
}

export const Q = {
  from,
  fromDecimal,
  fromDouble,
  ratio,
  add,
  dot,
  sub,
  mul,
  div,
  neg,
  abs: a => (a.n < ZERO ? neg(a) : a),
  cmp,
  sign,
  isZero: a => a.n === ZERO,
  isInt: a => a.d === ONE,
  toString: a => (a.d === ONE ? a.n.toString() : a.n + '/' + a.d),
  toNumber,
  bits
};
