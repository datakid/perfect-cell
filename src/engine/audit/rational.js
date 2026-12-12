export class Unsupported extends Error {}

export const ZERO = { n: 0n, d: 1n };
export const ONE = { n: 1n, d: 1n };
export const MAX_POWER = 64;
export const MAX_EXPONENT = 400;
export function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
}

export function ratio(n, d = 1n) {
  if (d === 0n) throw new Unsupported('zero denominator');
  const s = d < 0n ? -1n : 1n;
  const g = gcd(n, d);
  return { n: (s * n) / g, d: (s * d) / g };
}

export const add = (a, b) => ratio(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a, b) => ratio(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a, b) => ratio(a.n * b.n, a.d * b.d);
export const div = (a, b) => ratio(a.n * b.d, a.d * b.n);
export const neg = a => ({ n: -a.n, d: a.d });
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

export const dot = (u, v) => u.reduce((s, x, j) => add(s, mul(x, v[j])), ZERO);

export const vector = (list, length) => {
  if (!Array.isArray(list) || list.length !== length) throw new Unsupported('vector length');
  return list.map(parseRational);
};

export function holds(row, value) {
  const gap = sub(dot(row.a, value), row.b);
  return row.op === '=' ? sign(gap) === 0 : row.op === '<=' ? sign(gap) <= 0 : sign(gap) >= 0;
}

export function sensible(rows, y) {
  return rows.every((r, i) => (r.op === '=' ? true : r.op === '>=' ? sign(y[i]) >= 0 : sign(y[i]) <= 0));
}

export function combination(problem, weights) {
  return Array.from({ length: problem.n }, (_, j) => weights.reduce((s, w, i) => add(s, mul(w, problem.rows[i].a[j])), ZERO));
}
