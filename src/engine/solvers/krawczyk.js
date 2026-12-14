import { iv, point, mid, ivAdd, ivSub, ivMul } from '../num/interval.js';
import { splitBox } from './ibb.js';

const SPLIT = 0.3819660112501051;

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

function inverse(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let j = 0; j < n; j++) {
    let p = j;
    for (let k = j + 1; k < n; k++) if (Math.abs(M[k][j]) > Math.abs(M[p][j])) p = k;
    [M[p], M[j]] = [M[j], M[p]];
    const d = M[j][j];
    for (let k = j; k < 2 * n; k++) M[j][k] /= d;
    for (let i = 0; i < n; i++) {
      if (i === j) continue;
      const a = M[i][j];
      for (let k = j; k < 2 * n; k++) M[i][k] -= a * M[j][k];
    }
  }
  return M.map(row => row.slice(n));
}

function step(system, box) {
  const values = system.values(box);
  if (values && values.some(v => v.lo > 0 || v.hi < 0)) return { verdict: 'excluded' };
  const enclosure = system.evaluate(box);
  if (!enclosure) return { verdict: 'unresolved', doubt: values === null };
  const center = box.map(mid);
  const sampled = system.evaluate(center.map(point));
  if (!sampled) return { verdict: 'unresolved' };
  const R = inverse(sampled.jacobian.map(row => row.map(mid)));
  const image = krawczykImage(box, center, sampled.values, enclosure.jacobian, R);
  return { verdict: classifyBox(box, center, sampled.values, enclosure.jacobian, R), image };
}

function tighten(system, box, spend) {
  let current = box;
  for (let k = 0; k < 40; k++) {
    if (!spend(2 * system.cost)) break;
    const { image } = step(system, current);
    if (!image) break;
    const next = current.map((b, i) => iv(Math.max(b.lo, image.K[i].lo), Math.min(b.hi, image.K[i].hi)));
    const shrunk = next.some((b, i) => b.lo > current[i].lo || b.hi < current[i].hi);
    current = next;
    if (!shrunk) break;
  }
  return current;
}

function compress(boxes, limit) {
  if (boxes.length <= limit) return boxes;
  const order = boxes.slice().sort((a, b) => a[0].lo - b[0].lo || a[0].hi - b[0].hi);
  const size = Math.ceil(order.length / limit);
  const out = [];
  for (let i = 0; i < order.length; i += size) {
    const group = order.slice(i, i + size);
    out.push(group[0].map((_, k) => ({ lo: Math.min(...group.map(b => b[k].lo)), hi: Math.max(...group.map(b => b[k].hi)), d: group.some(b => b[k].d) })));
  }
  return out;
}

export function isolateRoots(system, box, { spend, maxDepth = 60, maxDoubtDepth = 12, maxBoxes = 20000, report = 32 }) {
  const n = box.length;
  if (!n || typeof spend !== 'function' || !box.every(b => Number.isFinite(b.lo) && Number.isFinite(b.hi) && b.lo <= b.hi && !b.d)) throw new RangeError('Root isolation needs a bounded box and a budget');
  const main = [{ box, depth: 0 }], later = [], list = [], unresolved = [];
  let boxes = 0, limit = false;
  while (main.length || later.length) {
    const deferred = main.length === 0;
    const entry = deferred ? later.pop() : main.pop();
    if (!deferred) {
      if (boxes >= maxBoxes || !spend(2 * system.cost)) {
        main.push(entry);
        limit = true;
        break;
      }
      boxes++;
      const { verdict, doubt } = step(system, entry.box);
      if (verdict === 'excluded') continue;
      if (verdict === 'unique') {
        list.push(tighten(system, entry.box, spend));
        continue;
      }
      if (doubt) {
        later.push(entry);
        continue;
      }
    }
    const pair = entry.depth < (deferred ? maxDoubtDepth : maxDepth) ? splitBox(entry.box, SPLIT) : null;
    if (!pair) {
      unresolved.push(entry.box);
      continue;
    }
    main.push({ box: pair[1], depth: entry.depth + 1 });
    main.push({ box: pair[0], depth: entry.depth + 1 });
  }
  for (const entry of main) unresolved.push(entry.box);
  for (const entry of later) unresolved.push(entry.box);
  return { list, unresolved: compress(unresolved, report), coverage: unresolved.length === 0 ? 'complete' : 'incomplete', limit, boxes };
}
