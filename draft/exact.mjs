export function gcd(a, b) {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
export function q(n, d = 1n) {
  if (d === 0n) throw new RangeError('Zero denominator');
  if (d < 0n) return q(-n, -d);
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}
const zero = q(0n);
export function decimal(text, maxShift = 1000) {
  const m = /^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:e([+-]?\d+))?$/i.exec(text);
  if (!m) throw new SyntaxError('Invalid decimal');
  const [a, b = ''] = m[2].split('.');
  const e = Number(m[3] || 0) - b.length;
  if (!Number.isSafeInteger(e) || Math.abs(e) > maxShift || a.length + b.length > maxShift) throw new RangeError('Literal exceeds exact budget');
  const n = BigInt((m[1] === '-' ? '-' : '') + (a + b));
  return e >= 0 ? q(n * 10n ** BigInt(e)) : q(n, 10n ** BigInt(-e));
}
export function neg(x) { return { n: -x.n, d: x.d }; }
export function add(x, y) {
  if (!x.n) return y;
  if (!y.n) return x;
  if (x.d === y.d) return q(x.n + y.n,x.d);
  const g = gcd(x.d, y.d);
  return q(x.n * (y.d / g) + y.n * (x.d / g), x.d * (y.d / g));
}
export function sub(x, y) { return add(x, neg(y)); }
export function mul(x, y) {
  if (!x.n || !y.n) return zero;
  if (x.d === 1n && y.d === 1n) return {n:x.n*y.n,d:1n};
  const a = gcd(x.n, y.d), b = gcd(y.n, x.d);
  return q((x.n / a) * (y.n / b), (x.d / b) * (y.d / a));
}
export function div(x, y) { return mul(x, q(y.d, y.n)); }
export function cmp(x, y) {
  const d = x.n * y.d - y.n * x.d;
  return d < 0n ? -1 : d > 0n ? 1 : 0;
}
export function toNumber({ n, d }) {
  if (n === 0n) return 0;
  const a = n < 0n ? -n : n;
  const shiftA = Math.max(0, a.toString(2).length - 53), shiftD = Math.max(0, d.toString(2).length - 53);
  return (n < 0n ? -1 : 1) * (Number(a >> BigInt(shiftA)) / Number(d >> BigInt(shiftD))) * 2 ** (shiftA - shiftD);
}
export const exactText = v => v.d === 1n ? String(v.n) : `${v.n}/${v.d}`;
export function qdot(a, b) {
  let sum = zero;
  for (let i = 0; i < a.length; i++) if (a[i].n && b[i].n) sum = add(sum,mul(a[i],b[i]));
  return sum;
}
export function exactSolve(A, b, { maxBits = 4096, spend = () => true } = {}) {
  const n = b.length;
  if (A.length !== n || A.some(row => row.length !== n)) throw new RangeError('Basis must be square');
  const within = r => r.n.toString(2).length <= maxBits && r.d.toString(2).length <= maxBits;
  const rows = A.map((row, i) => [...row, b[i]]);
  if (!rows.every(row => row.every(within))) return null;
  for (let j = 0; j < n; j++) {
    let p = j;
    while (p < n && rows[p][j].n === 0n) p++;
    if (p === n || !spend(n - j + 1)) return null;
    [rows[p], rows[j]] = [rows[j], rows[p]];
    const pivot = rows[j][j];
    for (let k = j; k <= n; k++) if (!within(rows[j][k] = div(rows[j][k], pivot))) return null;
    for (let i = 0; i < n; i++) if (i !== j && rows[i][j].n !== 0n) {
      if (!spend(n - j + 1)) return null;
      const scale = rows[i][j];
      for (let k = j; k <= n; k++) if (!within(rows[i][k] = sub(rows[i][k], mul(scale, rows[j][k])))) return null;
    }
  }
  return rows.map(row => row[n]);
}

const ax = (A, x) => A.map(row => qdot(row, x));
const ya = (A, y, n) => Array.from({ length: n }, (_, j) => qdot(A.map(row => row[j]), y));
export function checkStandardLP(A, b, c, cert) {
  if (!cert || b.length !== A.length || A.some(row => row.length !== c.length)) return false;
  const vector = (v, n) => Array.isArray(v) && v.length === n && Array.from(v).every(x => x && typeof x.n === 'bigint' && typeof x.d === 'bigint' && x.d > 0n);
  const feasible = x => vector(x, c.length) && x.every(v => v.n >= 0n) && ax(A, x).every((v, i) => cmp(v, b[i]) === 0);
  if (cert.kind === 'optimal') {
    const { x, y } = cert;
    return feasible(x) && vector(y, b.length) && ya(A, y, c.length).every((v, i) => cmp(v, c[i]) >= 0) && cmp(qdot(c, x), qdot(b, y)) === 0;
  }
  if (cert.kind === 'infeasible') {
    const { y } = cert;
    return vector(y, b.length) && ya(A, y, c.length).every(v => v.n >= 0n) && qdot(b, y).n < 0n;
  }
  if (cert.kind === 'unbounded') {
    const { x, ray } = cert;
    return feasible(x) && vector(ray, c.length) && ray.every(v => v.n >= 0n) && ax(A, ray).every(v => v.n === 0n) && qdot(c, ray).n > 0n;
  }
  return false;
}
