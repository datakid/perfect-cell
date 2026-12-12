import { Unsupported, ZERO, ONE, MAX_POWER, ratio, add, sub, mul, div, neg, sign, compare, parseDecimal, parseRational, fromDouble, dot, vector, holds, sensible, combination } from './rational.js';
class Indeterminate extends Error {}

const lesser = (a, b) => (compare(a, b) <= 0 ? a : b);
const greater = (a, b) => (compare(a, b) >= 0 ? a : b);
const raise = (q, k) => {
  let r = ONE;
  for (let i = 0; i < k; i++) r = mul(r, q);
  return r;
};
const iadd = (a, b) => [add(a[0], b[0]), add(a[1], b[1])];
const isub = (a, b) => [sub(a[0], b[1]), sub(a[1], b[0])];
const ineg = a => [neg(a[1]), neg(a[0])];
const imul = (a, b) => {
  const p = [mul(a[0], b[0]), mul(a[0], b[1]), mul(a[1], b[0]), mul(a[1], b[1])];
  return [p.reduce(lesser), p.reduce(greater)];
};
const idiv = (a, b) => {
  if (sign(b[0]) <= 0 && sign(b[1]) >= 0) throw new Indeterminate('division by an interval that contains 0');
  return imul(a, [div(ONE, b[1]), div(ONE, b[0])]);
};
const ipow = (a, k) => {
  if (k === 0) return [ONE, ONE];
  if (k < 0) return idiv([ONE, ONE], ipow(a, -k));
  if (k % 2 === 1 || sign(a[0]) >= 0) return [raise(a[0], k), raise(a[1], k)];
  if (sign(a[1]) <= 0) return [raise(a[1], k), raise(a[0], k)];
  return [ZERO, greater(raise(a[0], k), raise(a[1], k))];
};

const exactAlgebra = {
  num: q => q,
  add,
  sub,
  neg,
  mul,
  div,
  pow: (a, k) => (k >= 0 ? raise(a, k) : div(ONE, raise(a, -k)))
};

const degreeAlgebra = {
  num: () => 0,
  add: Math.max,
  sub: Math.max,
  neg: a => a,
  mul: (a, b) => a + b,
  div: (a, b) => {
    if (b !== 0) throw new Unsupported('division by an unknown expression');
    return a;
  },
  pow: (a, k) => {
    if (k < 0 && a !== 0) throw new Unsupported('negative power of an unknown expression');
    return a * Math.abs(k);
  }
};

const dualAlgebra = size => {
  const flat = () => Array.from({ length: size }, () => [ZERO, ZERO]);
  return {
    num: q => ({ v: [q, q], d: flat() }),
    add: (a, b) => ({ v: iadd(a.v, b.v), d: a.d.map((x, i) => iadd(x, b.d[i])) }),
    sub: (a, b) => ({ v: isub(a.v, b.v), d: a.d.map((x, i) => isub(x, b.d[i])) }),
    neg: a => ({ v: ineg(a.v), d: a.d.map(ineg) }),
    mul: (a, b) => ({ v: imul(a.v, b.v), d: a.d.map((x, i) => iadd(imul(x, b.v), imul(a.v, b.d[i]))) }),
    div: (a, b) => {
      const v = idiv(a.v, b.v);
      return { v, d: a.d.map((x, i) => idiv(isub(x, imul(v, b.d[i])), b.v)) };
    },
    pow: (a, k) => {
      if (k === 0) return { v: [ONE, ONE], d: flat() };
      const slope = imul([ratio(BigInt(k)), ratio(BigInt(k))], ipow(a.v, k - 1));
      return { v: ipow(a.v, k), d: a.d.map(x => imul(slope, x)) };
    }
  };
};

function walker(M, algebra) {
  const defs = new Map(M.defs.map(d => [d.slot, d.ast]));
  const index = new Map(M.unk.map((slot, j) => [slot, j]));
  return (root, inputs) => {
    const memo = new Map();
    const open = new Set();
    const slotValue = slot => {
      if (memo.has(slot)) return memo.get(slot);
      let value;
      if (defs.has(slot)) {
        if (open.has(slot)) throw new Unsupported('cycle');
        open.add(slot);
        value = go(defs.get(slot));
        open.delete(slot);
      } else if (index.has(slot)) value = inputs[index.get(slot)];
      else throw new Unsupported('slot');
      memo.set(slot, value);
      return value;
    };
    const go = node => {
      if (!node || typeof node !== 'object') throw new Unsupported('node');
      switch (node.t) {
        case 'num': return algebra.num(parseDecimal(node.text ?? String(node.v)));
        case 'var':
        case 'ref': return slotValue(node.slot);
        case 'neg': return algebra.neg(go(node.a));
        case 'pct': return algebra.mul(go(node.a), algebra.num(ratio(1n, 100n)));
        case 'add': return algebra.add(go(node.a), go(node.b));
        case 'sub': return algebra.sub(go(node.a), go(node.b));
        case 'mul': return algebra.mul(go(node.a), go(node.b));
        case 'div': return algebra.div(go(node.a), go(node.b));
        case 'pow': return algebra.pow(go(node.a), wholePower(M, node.b));
        default: throw new Unsupported(node.t);
      }
    };
    return go(root);
  };
}

function wholePower(M, node) {
  const none = Array(M.unk.length).fill(ZERO);
  if (walker(M, degreeAlgebra)(node, Array(M.unk.length).fill(1)) !== 0) throw new Unsupported('power of an unknown');
  const k = walker(M, exactAlgebra)(node, none);
  if (k.d !== 1n || k.n > BigInt(MAX_POWER) || k.n < BigInt(-MAX_POWER)) throw new Unsupported('power');
  return Number(k.n);
}

export function quadraticForm(M, n) {
  if (!M.obj) throw new Unsupported('goal');
  if (walker(M, degreeAlgebra)(M.obj.ast, Array(n).fill(1)) > 2) throw new Unsupported('degree');
  const walk = walker(M, exactAlgebra);
  const sgn = M.obj.sign > 0 ? ONE : neg(ONE);
  const point = (j, v, k = -1, w = ZERO) => Array.from({ length: n }, (_, i) => (i === j ? v : i === k ? w : ZERO));
  const at = x => mul(walk(M.obj.ast, x), sgn);
  const c0 = at(Array(n).fill(ZERO));
  const up = Array.from({ length: n }, (_, j) => at(point(j, ONE)));
  const down = Array.from({ length: n }, (_, j) => at(point(j, neg(ONE))));
  const g = up.map((v, j) => mul(sub(v, down[j]), ratio(1n, 2n)));
  const H = Array.from({ length: n }, () => Array(n).fill(ZERO));
  for (let i = 0; i < n; i++) {
    H[i][i] = sub(add(up[i], down[i]), mul(c0, ratio(2n)));
    for (let j = 0; j < i; j++) H[i][j] = H[j][i] = add(sub(sub(at(point(i, ONE, j, ONE)), up[i]), up[j]), c0);
  }
  return { H, g };
}

function semidefinite(H) {
  const A = H.map(r => r.slice());
  for (let k = 0; k < A.length; k++) {
    const d = A[k][k];
    if (sign(d) < 0) return false;
    if (sign(d) === 0) {
      if (A[k].slice(k).some(v => sign(v) !== 0)) return false;
      continue;
    }
    for (let i = k + 1; i < A.length; i++) {
      if (sign(A[i][k]) === 0) continue;
      const f = div(A[i][k], d);
      for (let j = k; j < A.length; j++) A[i][j] = sub(A[i][j], mul(f, A[k][j]));
    }
  }
  return true;
}

export function provesQuadratic(problem, cert) {
  const { rows, n, quad } = problem;
  if (!quad || cert.psd !== 'exact' || !Array.isArray(cert.active) || !Array.isArray(cert.H)) return false;
  if (cert.H.length !== n || cert.H.some(r => !Array.isArray(r) || r.length !== n)) return false;
  if (!cert.H.every((r, i) => r.every((v, j) => compare(parseRational(v), quad.H[i][j]) === 0))) return false;
  const x = vector(cert.x, n);
  const lam = vector(cert.lam, rows.length);
  if (!rows.every(r => holds(r, x)) || !sensible(rows, lam)) return false;
  const tight = rows.map(r => sign(sub(dot(r.a, x), r.b)) === 0);
  if (cert.active.some(i => !Number.isInteger(i) || i < 0 || i >= rows.length || !tight[i])) return false;
  if (!rows.every((r, i) => sign(lam[i]) === 0 || (tight[i] && (r.op === '=' || cert.active.includes(i))))) return false;
  const pull = combination(problem, lam);
  if (!quad.H.every((row, j) => sign(sub(add(dot(row, x), quad.g[j]), pull[j])) === 0)) return false;
  return semidefinite(quad.H);
}

const boundOf = v => (typeof v === 'number' ? fromDouble(v) : parseRational(v));

export function boxesOf(cert, n) {
  if (!Array.isArray(cert.boxes) || !cert.boxes.length || cert.boxes.length > MAX_BOXES) throw new Unsupported('boxes');
  return cert.boxes.map(b => {
    if (!b || !Array.isArray(b.lo) || !Array.isArray(b.hi) || b.lo.length !== n || b.hi.length !== n) throw new Unsupported('box');
    return b.lo.map((l, j) => [boundOf(l), boundOf(b.hi[j])]);
  });
}

export function provesEnclosure(M, cert) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.obj || M.ints.length) return false;
  const equations = M.cons.filter(k => k.op === '=');
  const inequalities = M.cons.filter(k => k.op !== '=');
  if (equations.length !== n) return false;
  const boxes = boxesOf(cert, n);
  const dual = dualAlgebra(n);
  const run = walker(M, dual);
  const system = (list, point) => list.map(k => dual.sub(run(k.la, point), run(k.ra, point)));
  const seat = ints => ints.map((v, j) => ({ v, d: Array.from({ length: n }, (_, i) => (i === j ? [ONE, ONE] : [ZERO, ZERO])) }));
  for (let k = 0; k < boxes.length; k++) {
    const X = boxes[k];
    if (X.some(([l, h]) => compare(l, h) >= 0)) return false;
    for (let m = 0; m < k; m++) if (X.every(([l, h], j) => compare(greater(l, boxes[m][j][0]), lesser(h, boxes[m][j][1])) < 0)) return false;
    try {
      const inside = system(inequalities, seat(X));
      if (!inequalities.every((q, i) => (q.op === '>' ? sign(inside[i].v[0]) >= 0 : sign(inside[i].v[1]) <= 0))) return false;
      const mid = X.map(([l, h]) => mul(add(l, h), ratio(1n, 2n)));
      const F0 = system(equations, seat(mid.map(m => [m, m])));
      const f0 = F0.map(f => f.v[0]);
      const C = inverse(F0.map(f => f.d.map(d => d[0])));
      if (!C) return false;
      const J = system(equations, seat(X)).map(f => f.d);
      for (let i = 0; i < n; i++) {
        const shift = sub(mid[i], dot(C[i], f0));
        let K = [shift, shift];
        for (let j = 0; j < n; j++) {
          let m = i === j ? [ONE, ONE] : [ZERO, ZERO];
          for (let r = 0; r < n; r++) m = isub(m, imul([C[i][r], C[i][r]], J[r][j]));
          K = iadd(K, imul(m, [sub(X[j][0], mid[j]), sub(X[j][1], mid[j])]));
        }
        if (compare(K[0], X[i][0]) <= 0 || compare(K[1], X[i][1]) >= 0) return false;
      }
    } catch (e) {
      if (e instanceof Indeterminate) return false;
      throw e;
    }
  }
  return true;
}

function inverse(M) {
  const n = M.length;
  const A = M.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? ONE : ZERO))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    while (p < n && sign(A[p][c]) === 0) p++;
    if (p === n) return null;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c];
    A[c] = A[c].map(v => div(v, d));
    for (let i = 0; i < n; i++) {
      if (i === c || sign(A[i][c]) === 0) continue;
      const f = A[i][c];
      A[i] = A[i].map((v, k) => sub(v, mul(f, A[c][k])));
    }
  }
  return A.map(row => row.slice(n));
}

const MAX_BOXES = 64;
const MAX_UNKNOWNS = 8;
