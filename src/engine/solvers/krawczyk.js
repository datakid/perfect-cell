import { point, ivAdd, ivSub, ivMul } from '../num/interval.js';

const finite = a => a && !a.d && Number.isFinite(a.lo) && Number.isFinite(a.hi) && a.lo <= a.hi;

function sum(values) {
  return values.reduce(ivAdd, point(0));
}

function valid(box, center, centerValue, jacobian, preconditioner) {
  const n = box.length;
  if (!n || center.length !== n || centerValue.length !== n || jacobian.length !== n || preconditioner.length !== n) return false;
  if (!box.every(finite)) return false;
  if (!center.every((c, i) => Number.isFinite(c) && c >= box[i].lo && c <= box[i].hi)) return false;
  if (!jacobian.every(row => row.length === n && row.every(finite))) return false;
  return preconditioner.every(row => row.length === n && row.every(Number.isFinite));
}

export function krawczykImage(box, center, centerValue, jacobian, preconditioner) {
  if (!valid(box, center, centerValue, jacobian, preconditioner)) return null;
  const M = preconditioner.map((row, i) => row.map((_, j) => ivSub(point(i === j ? 1 : 0), sum(row.map((y, k) => ivMul(point(y), jacobian[k][j]))))));
  const dx = box.map((b, i) => ivSub(b, point(center[i])));
  const K = preconditioner.map((row, i) => ivAdd(ivSub(point(center[i]), sum(row.map((y, k) => ivMul(point(y), centerValue[k])))), sum(M[i].map((m, j) => ivMul(m, dx[j])))));
  if (!K.every(finite)) return null;
  const norm = Math.max(...M.map(row => sum(row.map(v => point(Math.max(Math.abs(v.lo), Math.abs(v.hi))))).hi));
  return { K, M, norm };
}

export function classifyBox(box, center, centerValue, jacobian, preconditioner) {
  const image = krawczykImage(box, center, centerValue, jacobian, preconditioner);
  if (!image) return 'unresolved';
  const { K, norm } = image;
  if (K.some((k, i) => k.hi < box[i].lo || k.lo > box[i].hi)) return 'excluded';
  return norm < 1 && K.every((k, i) => k.lo > box[i].lo && k.hi < box[i].hi) ? 'unique' : 'unresolved';
}
