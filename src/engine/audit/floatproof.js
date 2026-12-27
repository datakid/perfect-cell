import { compileInterval, compileIntervalSystem } from '../eval/interval.js';
import { iv, point, mid, ivAdd, ivSub, ivMul, ivNeg } from '../num/interval.js';
import { compare, fromDouble, parseRational, add, mul, ZERO } from './rational.js';
import { rowBox } from './enclosure.js';
import { convexSheet } from '../classify/convexity.js';

const MAX_UNKNOWNS = 8;
const MAX_BOXES = 64;
const MAX_GAP_UNKNOWNS = 8;
const MAX_GAP_BOXES = 6000;

const isNumber = v => typeof v === 'number' && !Number.isNaN(v);

function guarded(build) {
  try {
    return build();
  } catch (e) {
    if (e instanceof Error && !(e instanceof RangeError)) return null;
    throw e;
  }
}

function inverse(A) {
  const n = A.length;
  const W = A.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(W[r][c]) > Math.abs(W[p][c])) p = r;
    if (!Number.isFinite(W[p][c]) || W[p][c] === 0) return null;
    [W[c], W[p]] = [W[p], W[c]];
    const d = W[c][c];
    W[c] = W[c].map(v => v / d);
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = W[r][c];
      W[r] = W[r].map((v, k) => v - f * W[c][k]);
    }
  }
  const out = W.map(row => row.slice(n));
  return out.every(row => row.every(Number.isFinite)) ? out : null;
}

const difference = k => ({ t: 'sub', a: k.la, b: k.ra });

function holds(op, v) {
  return !v.d && (op === '>' ? v.lo >= 0 : v.hi <= 0);
}

export function provesEnclosureFloat(M, cert) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.obj || M.ints.length) return false;
  const equations = M.cons.filter(k => k.op === '=');
  const inequalities = M.cons.filter(k => k.op !== '=');
  if (equations.length !== n || !Array.isArray(cert.boxes) || !cert.boxes.length || cert.boxes.length > MAX_BOXES) return false;
  const boxes = [];
  for (const b of cert.boxes) {
    if (!b || !Array.isArray(b.lo) || !Array.isArray(b.hi) || b.lo.length !== n || b.hi.length !== n) return false;
    if (!b.lo.every(isNumber) || !b.hi.every(isNumber) || !b.lo.every((l, j) => l < b.hi[j] && Number.isFinite(l) && Number.isFinite(b.hi[j]))) return false;
    boxes.push(b.lo.map((l, j) => iv(l, b.hi[j])));
  }
  const systems = guarded(() => ({ eq: compileIntervalSystem(equations.map(difference), M), ineq: inequalities.length ? compileIntervalSystem(inequalities.map(difference), M) : null }));
  if (!systems) return false;
  for (let k = 0; k < boxes.length; k++) {
    const X = boxes[k];
    for (let m = 0; m < k; m++) if (X.every((I, j) => Math.max(I.lo, boxes[m][j].lo) < Math.min(I.hi, boxes[m][j].hi))) return false;
    if (systems.ineq) {
      const inside = systems.ineq.values(X);
      if (!inside || !inequalities.every((q, i) => holds(q.op, inside[i]))) return false;
    }
    const c = X.map(mid);
    const centre = systems.eq.evaluate(c.map(point));
    const wide = systems.eq.evaluate(X);
    if (!centre || !wide) return false;
    const Y = inverse(centre.jacobian.map(row => row.map(mid)));
    if (!Y) return false;
    for (let i = 0; i < n; i++) {
      let K = point(c[i]);
      for (let r = 0; r < n; r++) K = ivSub(K, ivMul(point(Y[i][r]), centre.values[r]));
      for (let j = 0; j < n; j++) {
        let m = point(i === j ? 1 : 0);
        for (let r = 0; r < n; r++) m = ivSub(m, ivMul(point(Y[i][r]), wide.jacobian[r][j]));
        K = ivAdd(K, ivMul(m, ivSub(X[j], point(c[j]))));
      }
      if (K.d || !(K.lo > X[i].lo && K.hi < X[i].hi)) return false;
    }
  }
  return true;
}

function minimal(M, v) {
  return M.obj.sign > 0 ? v : ivNeg(v);
}

function goalOf(M) {
  return guarded(() => ({ natural: compileInterval(M.obj.ast, M), system: compileIntervalSystem([M.obj.ast], M) }));
}

export function provesGapFloat(M, cert, maxBoxes = MAX_GAP_BOXES) {
  const n = M.unk.length;
  if (!n || n > MAX_GAP_UNKNOWNS || !M.obj || M.ints.length) return false;
  const box = cert.box;
  if (!isNumber(cert.lower) || !isNumber(cert.upper) || !Number.isFinite(cert.lower) || !Number.isFinite(cert.upper) || !box) return false;
  const vector = v => Array.isArray(v) && v.length === n && v.every(isNumber);
  if (!vector(box.lo) || !vector(box.hi) || !vector(cert.xUpper) || !cert.xUpper.every(Number.isFinite)) return false;
  if (box.lo.some((l, j) => !(l <= box.hi[j]))) return false;
  const rows = rowBox(M, n);
  if (rows.rest.some(k => k.op === '=')) return false;
  const lower = box.lo.every((l, j) => (rows.lo[j] === null ? l === -Infinity : l === -Infinity || compare(fromDouble(l), rows.lo[j]) <= 0));
  const upper = box.hi.every((h, j) => (rows.hi[j] === null ? h === Infinity : h === Infinity || compare(fromDouble(h), rows.hi[j]) >= 0));
  if (!lower || !upper) return false;
  const at = cert.xUpper;
  if (!at.every((v, j) => (rows.lo[j] === null || compare(fromDouble(v), rows.lo[j]) >= 0) && (rows.hi[j] === null || compare(fromDouble(v), rows.hi[j]) <= 0))) return false;
  const goal = goalOf(M);
  const others = rows.rest.length ? guarded(() => compileIntervalSystem(rows.rest.map(difference), M)) : null;
  const pruners = rows.rest.length ? guarded(() => rows.rest.map(k => compileInterval(difference(k), M))) : [];
  if (!goal || (rows.rest.length && (!others || !pruners))) return false;
  if (others) {
    const values = others.values(at.map(point));
    if (!values || !rows.rest.every((k, i) => holds(k.op, values[i]))) return false;
  }
  const value = goal.system.values(at.map(point));
  if (!value || minimal(M, value[0]).hi > cert.upper) return false;
  let middle = null;
  const bound = X => {
    middle = null;
    if (rows.rest.some((k, i) => !pruners[i](X).d && (k.op === '<' ? pruners[i](X).lo > 0 : pruners[i](X).hi < 0))) return Infinity;
    const v = goal.natural(X);
    let best = v.d ? -Infinity : minimal(M, v).lo;
    if (best >= cert.lower) return best;
    if (X.every(I => Number.isFinite(I.lo) && Number.isFinite(I.hi))) {
      const c = X.map(mid);
      const centre = goal.system.values(c.map(point));
      middle = centre;
      const wide = goal.system.evaluate(X);
      if (centre && wide) {
        let w = centre[0];
        X.forEach((I, j) => {
          w = ivAdd(w, ivMul(wide.jacobian[0][j], ivSub(I, point(c[j]))));
        });
        if (!w.d) best = Math.max(best, minimal(M, w).lo);
      }
    }
    return best;
  };
  const stack = [box.lo.map((l, j) => iv(l, box.hi[j]))];
  let seen = 0;
  while (stack.length) {
    const X = stack.pop();
    if (++seen > maxBoxes) return false;
    if (bound(X) >= cert.lower) continue;
    const centre = X.map(I => point(mid(I)));
    const m = middle || goal.system.values(centre);
    const free = !others || (() => { const r = others.values(centre); return r && rows.rest.every((k, i) => holds(k.op, r[i])); })();
    if (m && free && minimal(M, m[0]).hi < cert.lower) return false;
    let widest = -1;
    X.forEach((I, j) => {
      const w = I.hi - I.lo;
      if (Number.isFinite(w) && w > 0 && (widest < 0 || w > X[widest].hi - X[widest].lo)) widest = j;
    });
    if (widest < 0) return false;
    const cut = mid(X[widest]);
    const left = X.slice();
    const right = X.slice();
    left[widest] = iv(X[widest].lo, cut);
    right[widest] = iv(cut, X[widest].hi);
    stack.push(right, left);
  }
  return true;
}

export function gapAgreesFloat(M, x, cert, slack) {
  if (!Array.isArray(x) && !(x instanceof Float64Array)) return false;
  if (x.length !== M.unk.length || !Array.from(x).every(Number.isFinite)) return false;
  const goal = goalOf(M);
  const value = goal && goal.system.values(Array.from(x, point));
  if (!value) return false;
  const v = minimal(M, value[0]);
  const room = slack * (1 + Math.max(Math.abs(v.lo), Math.abs(v.hi)));
  return v.hi >= cert.lower - room && v.lo <= cert.upper + room;
}

const RIM_BOXES = 2000;

const around = q => {
  const v = Number(q.n) / Number(q.d), e = Math.abs(v) * 1e-15;
  return q.d === 1n && Number.isSafeInteger(v) ? point(v) : iv(v - e - 1e-300, v + e + 1e-300);
};

export function provesConvexFloat(M, cert, equations = []) {
  const n = M.unk.length, { box, inner, lambda } = cert;
  if (!n || !M.obj || M.ints.length || M.classes.sheet === 'nonsmooth' || !box || !inner || !Array.isArray(cert.xUpper) || cert.xUpper.length !== n) return false;
  const vector = (v, size) => Array.isArray(v) && v.length === size && v.every(isNumber);
  const rows = rowBox(M, n);
  if (!vector(box.lo, n) || !vector(box.hi, n) || !vector(inner.lo, n) || !vector(inner.hi, n) || !vector(lambda, rows.rest.length)) return false;
  if (![...inner.lo, ...inner.hi, ...lambda, cert.lower, cert.upper].every(Number.isFinite)) return false;
  if (rows.rest.some((k, i) => k.op !== '=' && lambda[i] < 0) || rows.rest.filter(k => k.op === '=').length !== equations.length) return false;
  const exact = cert.xUpper.map(parseRational);
  for (let j = 0; j < n; j++) {
    if (rows.lo[j] !== null && (compare(fromDouble(box.lo[j]), rows.lo[j]) > 0 || compare(exact[j], rows.lo[j]) < 0)) return false;
    if (rows.hi[j] !== null && (compare(fromDouble(box.hi[j]), rows.hi[j]) < 0 || compare(exact[j], rows.hi[j]) > 0)) return false;
    if (rows.lo[j] === null && box.lo[j] !== -Infinity) return false;
    if (rows.hi[j] === null && box.hi[j] !== Infinity) return false;
    if (!(inner.lo[j] >= box.lo[j] && inner.hi[j] <= box.hi[j] && inner.lo[j] <= inner.hi[j])) return false;
  }
  if (!equations.every(r => compare(r.a.reduce((s, a, j) => add(s, mul(a, exact[j])), ZERO), r.b) === 0)) return false;
  const region = box.lo.map((l, j) => iv(l, box.hi[j]));
  const model = { ints: M.ints, unk: M.unk, defs: M.defs, obj: { sign: M.obj.sign, node: M.obj.ast }, cons: rows.rest.map(k => ({ op: k.op, l: k.la, r: k.ra })) };
  const convex = guarded(() => convexSheet(model, region, { wide: true }).convex);
  const system = guarded(() => compileIntervalSystem([M.obj.ast, ...rows.rest.map(difference)], M));
  if (!convex || !system) return false;
  const at = exact.map(around);
  const centre = at.map(I => point(mid(I)));
  const tangent = where => {
    const got = system.evaluate(where);
    if (!got) return null;
    let value = minimal(M, got.values[0]);
    let slope = got.jacobian[0].map(g => minimal(M, g));
    rows.rest.forEach((k, i) => {
      if (!lambda[i]) return;
      const w = point(k.op === '>' ? -lambda[i] : lambda[i]);
      value = ivAdd(value, ivMul(w, got.values[i + 1]));
      slope = slope.map((g, j) => ivAdd(g, ivMul(w, got.jacobian[i + 1][j])));
    });
    return { value, slope, goal: minimal(M, got.values[0]), rules: got.values.slice(1) };
  };
  const spread = (t, from, over) => t.slope.reduce((sum, g, j) => ivAdd(sum, ivMul(g, ivSub(over[j], from[j]))), t.value);
  const reported = tangent(at);
  if (!reported || reported.goal.d || reported.goal.hi > cert.upper) return false;
  if (!rows.rest.every((k, i) => k.op === '=' || holds(k.op, reported.rules[i]))) return false;
  const middle = tangent(centre);
  if (!middle) return false;
  const near = inner.lo.map((l, j) => iv(l, inner.hi[j]));
  const low = spread(middle, centre, near);
  if (low.d || !(low.lo >= cert.lower) || cert.upper - cert.lower > M.tol.audit * (1 + Math.abs(cert.upper))) return false;
  let work = RIM_BOXES;
  const above = face => {
    const c = face.map(I => point(mid(I)));
    const t = tangent(c);
    if (!t || t.value.d) return false;
    const floor = spread(t, c, face);
    if (!floor.d && floor.lo > cert.upper) return true;
    let wide = -1;
    face.forEach((I, k) => { if (I.hi > I.lo && (wide < 0 || I.hi - I.lo > face[wide].hi - face[wide].lo)) wide = k; });
    if (wide < 0 || --work < 0 || t.value.hi <= cert.upper) return false;
    const { lo, hi } = face[wide], half = mid(face[wide]);
    return [iv(lo, half), iv(half, hi)].every(part => above(face.map((I, k) => (k === wide ? part : I))));
  };
  return near.every((I, j) => [['lo', I.lo], ['hi', I.hi]].every(([side, end]) => end === box[side][j] || above(near.map((other, k) => (k === j ? point(end) : other)))));
}
