export class Unsupported extends Error {}

export const ZERO = { n: 0n, d: 1n };
export const ONE = { n: 1n, d: 1n };
const MAX_EXPONENT = 400;
const SMALL = 1n << 53n;

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y && (x >= SMALL || y >= SMALL)) [x, y] = [y, x % y];
  if (!y) return x;
  let p = Number(x);
  let q = Number(y);
  while (q) [p, q] = [q, p % q];
  return BigInt(p);
}

export function ratio(n, d = 1n) {
  if (d === 0n) throw new Unsupported('zero denominator');
  const s = d < 0n ? -1n : 1n;
  const g = gcd(n, d);
  return { n: (s * n) / g, d: (s * d) / g };
}

export const add = (a, b) => {
  if (a.n === 0n) return b;
  if (b.n === 0n) return a;
  const g = gcd(a.d, b.d);
  if (g === 1n) return { n: a.n * b.d + b.n * a.d, d: a.d * b.d };
  const bd = b.d / g;
  const t = a.n * bd + b.n * (a.d / g);
  const h = gcd(t, g);
  return { n: t / h, d: (a.d / h) * bd };
};
export const mul = (a, b) => {
  if (a.n === 0n || b.n === 0n) return ZERO;
  const g1 = gcd(a.n, b.d);
  const g2 = gcd(b.n, a.d);
  return { n: (a.n / g1) * (b.n / g2), d: (a.d / g2) * (b.d / g1) };
};
export const div = (a, b) => {
  if (b.n === 0n) throw new Unsupported('zero denominator');
  return mul(a, b.n < 0n ? { n: -b.d, d: -b.n } : { n: b.d, d: b.n });
};
export const neg = a => ({ n: -a.n, d: a.d });
export const sub = (a, b) => add(a, neg(b));
export const sign = a => (a.n > 0n ? 1 : a.n < 0n ? -1 : 0);
export const abs = a => (a.n < 0n ? neg(a) : a);
export const compare = (a, b) => sign(sub(a, b));

export function parseDecimal(text) {
  const m = /^(\d*)\.?(\d*)(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!m || m[1].length + m[2].length === 0) throw new Unsupported('number ' + text);
  const e = m[3] === undefined ? 0 : parseInt(m[3], 10);
  if (Math.abs(e) > MAX_EXPONENT) throw new Unsupported('exponent');
  const shift = e - m[2].length;
  const digits = BigInt(m[1] + m[2]);
  return shift >= 0 ? ratio(digits * 10n ** BigInt(shift)) : ratio(digits, 10n ** BigInt(-shift));
}

export function parseRational(text) {
  const m = typeof text === 'string' ? /^(-?\d+)(?:\/(\d+))?$/.exec(text) : null;
  if (!m) throw new Unsupported('rational ' + text);
  return ratio(BigInt(m[1]), BigInt(m[2] ?? '1'));
}

export function fromDouble(v) {
  if (!Number.isFinite(v)) throw new Unsupported('not finite');
  if (v === 0) return ZERO;
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, v);
  const high = view.getUint32(0);
  const low = view.getUint32(4);
  const exponent = (high >>> 20) & 0x7ff;
  if (exponent === 0) return ZERO;
  const mantissa = (BigInt(high & 0xfffff) << 32n) | BigInt(low) | (1n << 52n);
  const shift = exponent - 1075;
  const signed = high >>> 31 ? -mantissa : mantissa;
  return shift >= 0 ? ratio(signed * (1n << BigInt(shift))) : ratio(signed, 1n << BigInt(-shift));
}
