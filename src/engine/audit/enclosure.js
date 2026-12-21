import { Unsupported, ZERO, ONE, ratio, add as qadd, sub as qsub, mul as qmul, div as qdiv, neg, sign, compare as qcompare, parseDecimal, parseRational, fromDouble } from './rational.js';

let operations = 0;
let calls = 0;
const weigh = r => {
  operations++;
  if ((++calls & 15) === 0) operations += 16 * ((r.n.toString(16).length + r.d.toString(16).length) >> 2);
  return r;
};
const add = (a, b) => weigh(qadd(a, b));
const sub = (a, b) => weigh(qsub(a, b));
const mul = (a, b) => weigh(qmul(a, b));
const div = (a, b) => weigh(qdiv(a, b));
const compare = (a, b) => (weigh(qsub(a, b)), qcompare(a, b));

const MAX_POWER = 64;
const dot = (u, v) => u.reduce((acc, x, j) => add(acc, mul(x, v[j])), ZERO);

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
  pow: (a, k) => (k >= 0 ? raise(a, k) : div(ONE, raise(a, -k))),
  call: (fn, args) => {
    if (fn === 'abs' && args.length === 1) return sign(args[0]) < 0 ? neg(args[0]) : args[0];
    if ((fn === 'min' || fn === 'max') && args.length === 2) return (fn === 'min') === (compare(args[0], args[1]) <= 0) ? args[0] : args[1];
    throw new Unsupported(fn);
  }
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
        case 'call':
          if (!algebra.call) throw new Unsupported(node.t);
          return algebra.call(node.fn, node.args.map(go));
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
const MAX_GAP_BOXES = 4000;
const MAX_GAP_UNKNOWNS = 4;

function boundRows(M, n) {
  const degree = walker(M, degreeAlgebra);
  const exact = walker(M, exactAlgebra);
  const zero = Array(n).fill(ZERO);
  const lo = Array(n).fill(null);
  const hi = Array(n).fill(null);
  for (const k of M.cons) {
    if (k.op === '=' || degree(k.la, Array(n).fill(1)) > 1 || degree(k.ra, Array(n).fill(1)) > 1) return null;
    const g = x => sub(exact(k.la, x), exact(k.ra, x));
    const g0 = g(zero);
    const slope = zero.map((_, j) => sub(g(zero.map((v, i) => (i === j ? ONE : v))), g0));
    const used = slope.map((a, j) => (sign(a) === 0 ? -1 : j)).filter(j => j >= 0);
    if (used.length !== 1) return null;
    const j = used[0];
    const limit = neg(div(g0, slope[j]));
    const upper = (sign(slope[j]) > 0) === (k.op === '<');
    if (upper) hi[j] = hi[j] === null ? limit : lesser(hi[j], limit);
    else lo[j] = lo[j] === null ? limit : greater(lo[j], limit);
  }
  return lo.every(v => v !== null) && hi.every(v => v !== null) ? { lo, hi } : null;
}

function mentions(M, node, slot, seen = new Set()) {
  if (!node || typeof node !== 'object') return false;
  if (node.t === 'var' || node.t === 'ref') {
    if (node.slot === slot) return true;
    const d = M.defs.find(e => e.slot === node.slot);
    if (!d || seen.has(node.slot)) return false;
    seen.add(node.slot);
    return mentions(M, d.ast, slot, seen);
  }
  return ['a', 'b'].some(key => mentions(M, node[key], slot, seen)) || (Array.isArray(node.args) && node.args.some(a => mentions(M, a, slot, seen)));
}

export function soloBox(M) {
  const n = M.unk.length;
  const node = M.obj && M.obj.ast;
  if (!n || !node || node.t !== 'var' || !M.unk.includes(node.slot)) return null;
  const slot = node.slot;
  const j = M.unk.indexOf(slot);
  const degree = walker(M, degreeAlgebra);
  const exact = walker(M, exactAlgebra);
  const zero = Array(n).fill(ZERO);
  const ones = Array(n).fill(1);
  const lo = Array(n).fill(null);
  const hi = Array(n).fill(null);
  for (const k of M.cons) {
    let slope = null;
    let g0 = null;
    if (k.op !== '=') {
      try {
        if (degree(k.la, ones) <= 1 && degree(k.ra, ones) <= 1) {
          const g = x => sub(exact(k.la, x), exact(k.ra, x));
          g0 = g(zero);
          slope = zero.map((_, i) => sub(g(zero.map((v, m) => (m === i ? ONE : v))), g0));
        }
      } catch (e) {
        if (!(e instanceof Unsupported)) throw e;
      }
    }
    const used = slope ? slope.map((a, i) => (sign(a) === 0 ? -1 : i)).filter(i => i >= 0) : null;
    if (used && used.length === 0) continue;
    if (used && used.length === 1) {
      const i = used[0];
      const limit = neg(div(g0, slope[i]));
      const upper = (sign(slope[i]) > 0) === (k.op === '<');
      if (upper) hi[i] = hi[i] === null ? limit : lesser(hi[i], limit);
      else lo[i] = lo[i] === null ? limit : greater(lo[i], limit);
      continue;
    }
    const bare = (k.la.t === 'var' && k.la.slot === slot && !mentions(M, k.ra, slot)) || (k.ra.t === 'var' && k.ra.slot === slot && !mentions(M, k.la, slot));
    if ((mentions(M, k.la, slot) || mentions(M, k.ra, slot)) && !bare) return null;
  }
  const open = M.obj.sign > 0 ? 'hi' : 'lo';
  if (open === 'lo') lo[j] = null;
  else hi[j] = null;
  for (let i = 0; i < n; i++) {
    if ((lo[i] === null && !(i === j && open === 'lo')) || (hi[i] === null && !(i === j && open === 'hi'))) return null;
  }
  return { j, open, lo, hi };
}

export function provesGap(M, cert, maxBoxes = MAX_GAP_BOXES) {
  const n = M.unk.length;
  if (!n || n > MAX_GAP_UNKNOWNS || !M.obj || M.ints.length) return false;
  const vector = list => {
    if (!Array.isArray(list) || list.length !== n) throw new Unsupported('vector');
    return list.map(boundOf);
  };
  const finite = v => typeof v === 'string' || Number.isFinite(v);
  if (!finite(cert.lower) || !finite(cert.upper) || !cert.box) return false;
  const lower = boundOf(cert.lower);
  const upper = boundOf(cert.upper);
  const lo = vector(cert.box.lo);
  const hi = vector(cert.box.hi);
  const at = vector(cert.xUpper);
  let plain = null;
  try {
    plain = boundRows(M, n);
  } catch (e) {
    if (!(e instanceof Unsupported)) throw e;
  }
  const rows = plain || soloBox(M);
  if (!rows || lo.some((l, j) => compare(l, hi[j]) > 0)) return false;
  if (rows.lo.some((l, j) => l !== null && compare(lo[j], l) > 0) || rows.hi.some((h, j) => h !== null && compare(hi[j], h) < 0)) return false;
  const exact = walker(M, exactAlgebra);
  const side = M.obj.sign > 0 ? ONE : neg(ONE);
  const goal = x => mul(exact(M.obj.ast, x), side);
  if (compare(goal(at), upper) > 0) return false;
  const feasible = M.cons.every(k => {
    const g = sub(exact(k.la, at), exact(k.ra, at));
    if (k.op === '=') return sign(g) === 0;
    if (k.op === '>') return k.strict ? sign(g) > 0 : sign(g) >= 0;
    return k.strict ? sign(g) < 0 : sign(g) <= 0;
  });
  if (!feasible) return false;
  const dual = dualAlgebra(0);
  const range = walker(M, dual);
  const stack = [lo.map((l, j) => [l, hi[j]])];
  let seen = 0;
  while (stack.length) {
    const X = stack.pop();
    if (++seen > maxBoxes) return false;
    let bound = null;
    try {
      const v = range(M.obj.ast, X.map(I => ({ v: I, d: [] }))).v;
      bound = sign(side) > 0 ? v[0] : neg(v[1]);
    } catch (e) {
      if (!(e instanceof Indeterminate)) throw e;
    }
    if (bound !== null && compare(bound, lower) >= 0) continue;
    const middle = X.map(([l, h]) => mul(add(l, h), ratio(1n, 2n)));
    if (compare(goal(middle), lower) < 0) return false;
    let widest = 0;
    X.forEach(([l, h], j) => {
      if (compare(sub(h, l), sub(X[widest][1], X[widest][0])) > 0) widest = j;
    });
    if (sign(sub(X[widest][1], X[widest][0])) === 0) return false;
    const left = X.map(I => I.slice());
    const right = X.map(I => I.slice());
    left[widest][1] = middle[widest];
    right[widest][0] = middle[widest];
    stack.push(right, left);
  }
  return true;
}

export function gapProbe(M, cert, boxes) {
  calls = 0;
  const began = operations;
  try {
    const complete = provesGap(M, cert, boxes);
    return { complete, units: operations - began };
  } catch (e) {
    if (e instanceof Unsupported) return { complete: false, units: 0 };
    throw e;
  }
}

export function gapAgrees(M, x, cert, slack) {
  if (x.length !== M.unk.length) return false;
  const side = M.obj.sign > 0 ? ONE : neg(ONE);
  const v = mul(walker(M, exactAlgebra)(M.obj.ast, Array.from(x, fromDouble)), side);
  const room = mul(slack, add(ONE, sign(v) < 0 ? neg(v) : v));
  return compare(v, sub(boundOf(cert.lower), room)) >= 0 && compare(v, add(boundOf(cert.upper), room)) <= 0;
}
