const bits = new DataView(new ArrayBuffer(8));
export function nextUp(x) {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  bits.setFloat64(0, x);
  bits.setBigUint64(0, bits.getBigUint64(0) + (x > 0 ? 1n : -1n));
  return bits.getFloat64(0);
}
export const nextDown = x => -nextUp(-x);
export const point = x => [x, x];
const full = () => [-Infinity, Infinity];
const outward = (l, u) => Number.isNaN(l) || Number.isNaN(u) ? full() : [nextDown(l), nextUp(u)];
const finite = x => x && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1];
export const add = (x, y) => outward(x[0] + y[0], x[1] + y[1]);
export const neg = x => [-x[1], -x[0]];
export const sub = (x, y) => add(x, neg(y));
export function mul(x, y) {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return outward(Math.min(...p), Math.max(...p));
}
export function div(x, y) {
  if (y[0] <= 0 && y[1] >= 0) return null;
  return mul(x, outward(1 / y[1], 1 / y[0]));
}
export function square(x) {
  const hi = Math.max(Math.abs(x[0]), Math.abs(x[1]));
  const lo = x[0] <= 0 && x[1] >= 0 ? 0 : Math.min(Math.abs(x[0]), Math.abs(x[1]));
  return [Math.max(0, nextDown(lo * lo)), nextUp(hi * hi)];
}
const sum = xs => xs.reduce(add, point(0));
const scale = (a, x) => mul(point(a), x);
export function classifyBox(box, center, centerValue, jacobian, preconditioner) {
  const n = box.length;
  if (!n || center.length !== n || centerValue.length !== n || jacobian.length !== n || preconditioner.length !== n) return 'unresolved';
  if (!box.every(finite) || !centerValue.every(finite) || !center.every((c, i) => Number.isFinite(c) && c >= box[i][0] && c <= box[i][1])) return 'unresolved';
  if (!jacobian.every(row => row.length === n && row.every(finite)) || !preconditioner.every(row => row.length === n && row.every(Number.isFinite))) return 'unresolved';
  const M = preconditioner.map((row, i) => row.map((_, j) => sub(point(i === j ? 1 : 0), sum(row.map((y, k) => scale(y, jacobian[k][j]))))));
  const dx = box.map((b, i) => sub(b, point(center[i])));
  const K = preconditioner.map((row, i) => add(sub(point(center[i]), sum(row.map((y, k) => scale(y, centerValue[k])))), sum(M[i].map((m, j) => mul(m, dx[j])))));
  if (!K.every(finite)) return 'unresolved';
  if (K.some((k, i) => k[1] < box[i][0] || k[0] > box[i][1])) return 'excluded';
  const norm = Math.max(...M.map(row => sum(row.map(v => point(Math.max(Math.abs(v[0]), Math.abs(v[1])))))[1]));
  return norm < 1 && K.every((k, i) => k[0] > box[i][0] && k[1] < box[i][1]) ? 'unique' : 'unresolved';
}
