import { classifyBox, point } from './interval.mjs';
import { intervalSystem } from './interval-system.mjs';

const midpoint = ([a, b]) => a / 2 + b / 2;
const contains = (a, b) => a.every(([l, h], i) => l <= b[i][0] && h >= b[i][1]);
const intersects = (a, b) => a.every(([l, h], i) => l <= b[i][1] && h >= b[i][0]);
function inverse(A) {
  const n = A.length;
  const M = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => Number(i === j))]);
  for (let j = 0; j < n; j++) {
    let p = j;
    for (let k = j + 1; k < n; k++) if (Math.abs(M[k][j]) > Math.abs(M[p][j])) p = k;
    if (!Number.isFinite(M[p][j]) || M[p][j] === 0) return null;
    [M[p], M[j]] = [M[j], M[p]];
    const d = M[j][j];
    for (let k = j; k < n * 2; k++) M[j][k] /= d;
    for (let i = 0; i < n; i++) if (i !== j) {
      const a = M[i][j];
      for (let k = j; k < n * 2; k++) M[i][k] -= a * M[j][k];
    }
  }
  const R = M.map(row => row.slice(n));
  return R.every(row => row.every(Number.isFinite)) ? R : null;
}

function split(box) {
  let axis = -1, width = -1;
  for (let i = 0; i < box.length; i++) {
    const [a, b] = box[i], m = midpoint(box[i]);
    if (m > a && m < b && b - a > width) { axis = i; width = b - a; }
  }
  if (axis < 0) return null;
  const [a, b] = box[axis], m = midpoint(box[axis]);
  const l = midpoint([a, m]), h = midpoint([m, b]);
  return [box.map((bound, i) => i === axis ? [a, h] : bound), box.map((bound, i) => i === axis ? [l, b] : bound)];
}

export function isolateRoots(expressions, names, box, { spend, definition, maxDepth = 48 } = {}) {
  const n = names.length;
  if (!n || n !== expressions.length || n !== box.length || !box.every(([l, h]) => Number.isFinite(l) && Number.isFinite(h) && l <= h) || typeof spend !== 'function') throw new RangeError('Root isolation needs a bounded square system and a budget');
  const stack = [{ box, depth: 0 }], roots = [], unresolved = [];
  function check(domain) {
    const system = intervalSystem(expressions, names, domain, definition);
    if (!system) return 'unresolved';
    if (system.values.some(([l, h]) => l > 0 || h < 0)) return 'excluded';
    const center = domain.map(midpoint);
    const sampled = intervalSystem(expressions, names, center.map(point), definition);
    const R = sampled && inverse(sampled.jacobian.map(row => row.map(midpoint)));
    return R ? classifyBox(domain, center, sampled.values, system.jacobian, R) : 'unresolved';
  }
  while (stack.length && spend(1)) {
    const entry = stack.pop(), domain = entry.box;
    if (roots.some(r => contains(r, domain))) continue;
    const result = check(domain);
    if (result === 'excluded') continue;
    if (result === 'unique') {
      for (let i = roots.length - 1; i >= 0; i--) if (contains(domain, roots[i])) roots.splice(i, 1);
      roots.push(domain);
      continue;
    }
    const pair = entry.depth < maxDepth ? split(domain) : null;
    if (pair) stack.push({ box: pair[1], depth: entry.depth + 1 }, { box: pair[0], depth: entry.depth + 1 });
    else unresolved.push(domain);
  }
  for (const entry of stack) unresolved.push(entry.box);
  const unknown = unresolved.filter(b => !roots.some(r => contains(r, b)));
  const overlap = [];
  for (let i = 0; i < roots.length; i++) for (let j = i + 1; j < roots.length; j++) if (intersects(roots[i], roots[j])) overlap.push([i, j]);
  return { roots, unresolved: unknown, overlap, coverageComplete: unknown.length === 0, distinctCount: unknown.length || overlap.length ? null : roots.length };
}
