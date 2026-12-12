const BLANK = new Set(['empty', 'calc', 'false', 'ask', 'free']);
const EXACT_KINDS = new Set(['lp-optimal', 'lp-feasible', 'lp-infeasible', 'lp-unbounded', 'milp', 'qp-kkt']);
const ENCLOSED_KINDS = new Set(['enclosure', 'gap']);
const RANK = { unproven: 1, verified: 2, enclosed: 3, exact: 4 };

class Unsupported extends Error {}

const ZERO = { n: 0n, d: 1n };
const ONE = { n: 1n, d: 1n };
const KINDS_OF = { optimal: ['lp-optimal', 'milp', 'qp-kkt'], solved: ['lp-feasible', 'lp-optimal', 'milp'], infeasible: ['lp-infeasible', 'milp'], unbounded: ['lp-unbounded'] };
const OPERATOR = { '<': '<=', '>': '>=', '=': '=' };
const MAX_POWER = 512;
const MAX_BITS = 20000;
const MAX_EXPONENT = 400;
const AGREE = { n: 1n, d: 1000000000n };

function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
}

function ratio(n, d = 1n) {
  if (d === 0n) throw new Unsupported('zero denominator');
  const s = d < 0n ? -1n : 1n;
  const g = gcd(n, d);
  return { n: (s * n) / g, d: (s * d) / g };
}

const add = (a, b) => ratio(a.n * b.d + b.n * a.d, a.d * b.d);
const sub = (a, b) => ratio(a.n * b.d - b.n * a.d, a.d * b.d);
const mul = (a, b) => ratio(a.n * b.n, a.d * b.d);
const div = (a, b) => ratio(a.n * b.d, a.d * b.n);
const neg = a => ({ n: -a.n, d: a.d });
const sign = a => (a.n > 0n ? 1 : a.n < 0n ? -1 : 0);
const abs = a => (a.n < 0n ? neg(a) : a);
const compare = (a, b) => sign(sub(a, b));

function parseDecimal(text) {
  const m = /^(\d*)\.?(\d*)(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!m || m[1].length + m[2].length === 0) throw new Unsupported('number ' + text);
  const e = m[3] === undefined ? 0 : parseInt(m[3], 10);
  if (Math.abs(e) > MAX_EXPONENT) throw new Unsupported('exponent');
  const shift = e - m[2].length;
  const digits = BigInt(m[1] + m[2]);
  return shift >= 0 ? ratio(digits * 10n ** BigInt(shift)) : ratio(digits, 10n ** BigInt(-shift));
}

function parseRational(text) {
  const m = typeof text === 'string' ? /^(-?\d+)(?:\/(\d+))?$/.exec(text) : null;
  if (!m) throw new Unsupported('rational ' + text);
  return ratio(BigInt(m[1]), BigInt(m[2] ?? '1'));
}

function fromDouble(v) {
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

const constant = c => ({ c, a: new Map() });
const isConstant = f => f.a.size === 0;

function scaled(f, k) {
  const a = new Map();
  if (sign(k) !== 0) for (const [j, v] of f.a) a.set(j, mul(v, k));
  return { c: mul(f.c, k), a };
}

function combined(f, g, k) {
  const a = new Map(f.a);
  for (const [j, v] of g.a) {
    const w = add(a.get(j) ?? ZERO, mul(v, k));
    if (sign(w) === 0) a.delete(j);
    else a.set(j, w);
  }
  return { c: add(f.c, mul(g.c, k)), a };
}

const zeroMatrix = n => Array.from({ length: n }, () => Array(n).fill(ZERO));

function quadReader(M) {
  const defs = new Map(M.defs.map(d => [d.slot, d.ast]));
  const index = new Map(M.unk.map((slot, j) => [slot, j]));
  const memo = new Map();
  const open = new Set();
  const make = (c, a = new Map(), q = new Map()) => ({ c, a, q });
  const mapScale = (m, k) => new Map([...m].map(([key, v]) => [key, mul(v, k)]));
  const mapJoin = (m, o, k) => {
    const out = new Map(m);
    for (const [key, v] of o) out.set(key, out.has(key) ? add(out.get(key), mul(v, k)) : mul(v, k));
    return out;
  };
  const scaleForm = (f, k) => make(mul(f.c, k), mapScale(f.a, k), mapScale(f.q, k));
  const join = (f, g, k) => make(add(f.c, mul(g.c, k)), mapJoin(f.a, g.a, k), mapJoin(f.q, g.q, k));
  const plain = f => f.a.size === 0 && f.q.size === 0;
  const times = (f, g) => {
    if (plain(f)) return scaleForm(g, f.c);
    if (plain(g)) return scaleForm(f, g.c);
    if (f.q.size || g.q.size) throw new Unsupported('degree');
    const q = new Map();
    const a = new Map();
    const put = (m, key, v) => m.set(key, m.has(key) ? add(m.get(key), v) : v);
    for (const [i, u] of f.a) for (const [j, v] of g.a) put(q, i <= j ? i + ',' + j : j + ',' + i, mul(u, v));
    for (const [i, u] of f.a) put(a, i, mul(u, g.c));
    for (const [j, v] of g.a) put(a, j, mul(v, f.c));
    return make(mul(f.c, g.c), a, q);
  };
  const read = node => {
    if (!node || typeof node !== 'object') throw new Unsupported('node');
    switch (node.t) {
      case 'num':
        return make(parseDecimal(node.text ?? String(node.v)));
      case 'var':
      case 'ref':
        return slotForm(node.slot);
      case 'neg':
        return scaleForm(read(node.a), neg(ONE));
      case 'pct':
        return scaleForm(read(node.a), ratio(1n, 100n));
      case 'add':
        return join(read(node.a), read(node.b), ONE);
      case 'sub':
        return join(read(node.a), read(node.b), neg(ONE));
      case 'mul':
        return times(read(node.a), read(node.b));
      case 'div': {
        const g = read(node.b);
        if (!plain(g)) throw new Unsupported('division');
        return scaleForm(read(node.a), div(ONE, g.c));
      }
      case 'pow': {
        const k = read(node.b);
        if (!plain(k) || k.c.d !== 1n) throw new Unsupported('power');
        const base = read(node.a);
        if (k.c.n === 0n) return make(ONE);
        if (k.c.n === 1n) return base;
        if (k.c.n === 2n) return times(base, base);
        throw new Unsupported('power');
      }
      default:
        throw new Unsupported(node.t);
    }
  };
  const slotForm = slot => {
    if (memo.has(slot)) return memo.get(slot);
    let form;
    if (defs.has(slot)) {
      if (open.has(slot)) throw new Unsupported('cycle');
      open.add(slot);
      form = read(defs.get(slot));
      open.delete(slot);
    } else if (index.has(slot)) form = make(ZERO, new Map([[index.get(slot), ONE]]));
    else throw new Unsupported('slot');
    memo.set(slot, form);
    return form;
  };
  return read;
}

function isPSD(H) {
  const A = H.map(r => r.slice());
  const n = A.length;
  for (let k = 0; k < n; k++) {
    const d = A[k][k];
    if (sign(d) < 0) return false;
    if (sign(d) === 0) {
      for (let j = k + 1; j < n; j++) if (sign(A[k][j]) !== 0) return false;
      continue;
    }
    for (let i = k + 1; i < n; i++) {
      if (sign(A[i][k]) === 0) continue;
      const f = div(A[i][k], d);
      for (let j = k + 1; j < n; j++) A[i][j] = sub(A[i][j], mul(f, A[k][j]));
    }
  }
  return true;
}

function provesQP(problem, cert) {
  const { n, rows, H, c } = problem;
  if (problem.ints.length || !Array.isArray(cert.lam)) return false;
  const x = vector(cert.x, n);
  const lam = vector(cert.lam, rows.length);
  if (!rows.every(r => holds(r, x))) return false;
  for (let i = 0; i < rows.length; i++) {
    const s = sign(lam[i]);
    if ((rows[i].op === '<=' && s > 0) || (rows[i].op === '>=' && s < 0)) return false;
    if (s !== 0 && sign(sub(dot(rows[i].a, x), rows[i].b)) !== 0) return false;
  }
  for (let j = 0; j < n; j++) {
    let r = add(dot(H[j], x), c[j]);
    for (let i = 0; i < rows.length; i++) r = sub(r, mul(lam[i], rows[i].a[j]));
    if (sign(r) !== 0) return false;
  }
  return isPSD(H);
}

function affineReader(M) {
  const defs = new Map(M.defs.map(d => [d.slot, d.ast]));
  const index = new Map(M.unk.map((slot, j) => [slot, j]));
  const memo = new Map();
  const open = new Set();
  const read = node => {
    if (!node || typeof node !== 'object') throw new Unsupported('node');
    switch (node.t) {
      case 'num':
        return constant(parseDecimal(node.text ?? String(node.v)));
      case 'var':
      case 'ref':
        return slotForm(node.slot);
      case 'neg':
        return scaled(read(node.a), neg(ONE));
      case 'pct':
        return scaled(read(node.a), ratio(1n, 100n));
      case 'add':
        return combined(read(node.a), read(node.b), ONE);
      case 'sub':
        return combined(read(node.a), read(node.b), neg(ONE));
      case 'mul': {
        const f = read(node.a);
        const g = read(node.b);
        if (isConstant(f)) return scaled(g, f.c);
        if (isConstant(g)) return scaled(f, g.c);
        throw new Unsupported('product of two unknowns');
      }
      case 'div': {
        const g = read(node.b);
        if (!isConstant(g)) throw new Unsupported('division');
        return scaled(read(node.a), div(ONE, g.c));
      }
      case 'pow': {
        const k = read(node.b);
        if (!isConstant(k) || k.c.d !== 1n || abs(k.c).n > BigInt(MAX_POWER)) throw new Unsupported('power');
        const times = Number(abs(k.c).n);
        if (times === 0) return constant(ONE);
        const base = read(node.a);
        if (times === 1 && k.c.n > 0n) return base;
        if (!isConstant(base)) throw new Unsupported('power of an unknown');
        const width = Math.max(abs(base.c).n.toString(2).length, base.c.d.toString(2).length);
        if (width * times > MAX_BITS) throw new Unsupported('size');
        const e = BigInt(times);
        const top = abs(base.c).n ** e;
        const out = { n: base.c.n < 0n && times % 2 === 1 ? -top : top, d: base.c.d ** e };
        return constant(k.c.n < 0n ? ratio(out.d, out.n) : out);
      }
      default:
        throw new Unsupported(node.t);
    }
  };
  const slotForm = slot => {
    if (memo.has(slot)) return memo.get(slot);
    let form;
    if (defs.has(slot)) {
      if (open.has(slot)) throw new Unsupported('cycle');
      open.add(slot);
      form = read(defs.get(slot));
      open.delete(slot);
    } else if (index.has(slot)) form = { c: ZERO, a: new Map([[index.get(slot), ONE]]) };
    else throw new Unsupported('slot');
    memo.set(slot, form);
    return form;
  };
  return read;
}

function problemOf(M) {
  if (![M.cons, M.defs, M.unk, M.ints].every(Array.isArray)) throw new Unsupported('model');
  const n = M.unk.length;
  const read = affineReader(M);
  const dense = f => Array.from({ length: n }, (_, j) => f.a.get(j) ?? ZERO);
  const rows = M.cons.map(k => {
    const L = read(k.la);
    const R = read(k.ra);
    const a = dense(L).map((v, j) => sub(v, dense(R)[j]));
    return { a, op: OPERATOR[k.op], b: sub(R.c, L.c) };
  });
  let goal = Array(n).fill(ZERO);
  let H = zeroMatrix(n);
  if (M.obj) {
    const flip = v => (M.obj.sign > 0 ? v : neg(v));
    try {
      goal = dense(read(M.obj.ast)).map(flip);
    } catch (e) {
      if (!(e instanceof Unsupported)) throw e;
      const f = quadReader(M)(M.obj.ast);
      goal = Array.from({ length: n }, (_, j) => flip(f.a.get(j) ?? ZERO));
      H = zeroMatrix(n);
      for (const [key, v] of f.q) {
        const [i, j] = key.split(',').map(Number);
        const t = flip(v);
        if (i === j) H[i][i] = mul(t, ratio(2n, 1n));
        else H[i][j] = H[j][i] = t;
      }
    }
  }
  return { n, rows, c: goal, ints: M.ints, H };
}

const dot = (u, v) => u.reduce((s, x, j) => add(s, mul(x, v[j])), ZERO);

const vector = (list, length) => {
  if (!Array.isArray(list) || list.length !== length) throw new Unsupported('vector length');
  return list.map(parseRational);
};

function holds(row, value) {
  const gap = sub(dot(row.a, value), row.b);
  return row.op === '=' ? sign(gap) === 0 : row.op === '<=' ? sign(gap) <= 0 : sign(gap) >= 0;
}

function sensible(rows, y) {
  return rows.every((r, i) => (r.op === '=' ? true : r.op === '>=' ? sign(y[i]) >= 0 : sign(y[i]) <= 0));
}

function combination(problem, weights) {
  return Array.from({ length: problem.n }, (_, j) => weights.reduce((s, w, i) => add(s, mul(w, problem.rows[i].a[j])), ZERO));
}

const vanishes = list => list.every(v => sign(v) === 0);
const same = (u, v) => u.every((x, j) => compare(x, v[j]) === 0);

const MAX_LEAVES = 2000;

const boundRow = (problem, j, op, value) => ({ a: Array.from({ length: problem.n }, (_, k) => (k === j ? ONE : ZERO)), op, b: ratio(value) });

function boxOf(leaf, problem) {
  const side = list => {
    if (!Array.isArray(list) || list.length !== problem.n) throw new Unsupported('bounds');
    return list.map((v, j) => {
      if (v === null) return null;
      const q = parseRational(v);
      if (q.d !== 1n || !problem.ints.includes(j)) throw new Unsupported('bound');
      return q.n;
    });
  };
  return { lo: side(leaf.lo), hi: side(leaf.hi) };
}

function contradiction(problem, box, proof) {
  if (!Array.isArray(proof.u) || !Array.isArray(proof.rows) || proof.u.length !== proof.rows.length) return false;
  const rows = proof.rows.map(ref => {
    if (ref && 'row' in ref && problem.rows[ref.row]) return problem.rows[ref.row];
    const value = ref && (ref.side === 'lo' || ref.side === 'hi') ? box[ref.side][ref.var] : undefined;
    if (value === null || value === undefined) throw new Unsupported('row reference');
    return boundRow(problem, ref.var, ref.side === 'lo' ? '>=' : '<=', value);
  });
  const u = proof.u.map(parseRational);
  const part = { n: problem.n, rows };
  const total = dot(rows.map(r => r.b), u);
  const works = (w, t) => sensible(rows, w.map(neg)) && vanishes(combination(part, w)) && sign(t) < 0;
  return works(u, total) || works(u.map(neg), neg(total));
}

function noBetter(problem, box, proof, best) {
  const y = vector(proof.y, problem.rows.length);
  if (!sensible(problem.rows, y)) return false;
  const used = combination(problem, y);
  let value = dot(problem.rows.map(r => r.b), y);
  for (let j = 0; j < problem.n; j++) {
    const reduced = sub(problem.c[j], used[j]);
    if (sign(reduced) === 0) continue;
    const edge = (sign(reduced) > 0 ? box.lo : box.hi)[j];
    if (edge === null) return false;
    value = add(value, mul(reduced, ratio(edge)));
  }
  return compare(value, best) >= 0;
}

function covers(boxes, ints) {
  const within = (leaf, box) => ints.every(j => (leaf.lo[j] === null || (box.lo[j] !== null && box.lo[j] >= leaf.lo[j])) && (leaf.hi[j] === null || (box.hi[j] !== null && box.hi[j] <= leaf.hi[j])));
  const meets = (leaf, box) => ints.every(j => {
    const lo = leaf.lo[j] === null || (box.lo[j] !== null && box.lo[j] > leaf.lo[j]) ? box.lo[j] : leaf.lo[j];
    const hi = leaf.hi[j] === null || (box.hi[j] !== null && box.hi[j] < leaf.hi[j]) ? box.hi[j] : leaf.hi[j];
    return lo === null || hi === null || lo <= hi;
  });
  const split = (box, j, at, depth) => {
    const low = { lo: box.lo, hi: box.hi.slice() };
    const high = { lo: box.lo.slice(), hi: box.hi };
    low.hi[j] = at;
    high.lo[j] = at + 1n;
    return go(low, depth + 1) && go(high, depth + 1);
  };
  const go = (box, depth) => {
    if (depth > MAX_LEAVES) return false;
    if (boxes.some(leaf => within(leaf, box))) return true;
    for (const leaf of boxes) {
      if (!meets(leaf, box)) continue;
      for (const j of ints) {
        if (leaf.hi[j] !== null && (box.hi[j] === null || leaf.hi[j] < box.hi[j])) return split(box, j, leaf.hi[j], depth);
        if (leaf.lo[j] !== null && (box.lo[j] === null || leaf.lo[j] > box.lo[j])) return split(box, j, leaf.lo[j] - 1n, depth);
      }
    }
    return false;
  };
  const blank = boxes[0].lo.map(() => null);
  return go({ lo: blank, hi: blank.slice() }, 0);
}

function provesWhole(problem, cert) {
  if (!problem.ints.length || !Array.isArray(cert.leaves) || !cert.leaves.length || cert.leaves.length > MAX_LEAVES) return false;
  let best = null;
  if (cert.x !== null) {
    const x = vector(cert.x, problem.n);
    if (!problem.rows.every(r => holds(r, x)) || !problem.ints.every(j => x[j].d === 1n)) return false;
    best = dot(problem.c, x);
  }
  const boxes = [];
  for (const leaf of cert.leaves) {
    if (!leaf || typeof leaf !== 'object') return false;
    const box = boxOf(leaf, problem);
    const proof = leaf.cert;
    const sound = proof?.kind === 'lp-infeasible' ? contradiction(problem, box, proof) : proof?.kind === 'lp-optimal' && best !== null && noBetter(problem, box, proof, best);
    if (!sound) return false;
    boxes.push(box);
  }
  return covers(boxes, problem.ints);
}

function proves(problem, cert) {
  const { rows, n } = problem;
  if (cert.kind === 'qp-kkt') return provesQP(problem, cert);
  if (problem.H.some(r => r.some(v => sign(v) !== 0))) return false;
  if (cert.kind === 'milp') return provesWhole(problem, cert);
  if (problem.ints.length) return false;
  switch (cert.kind) {
    case 'lp-feasible': {
      const x = vector(cert.x, n);
      return rows.every(r => holds(r, x));
    }
    case 'lp-optimal': {
      const x = vector(cert.x, n);
      const y = vector(cert.y, rows.length);
      return rows.every(r => holds(r, x)) && sensible(rows, y) && same(combination(problem, y), problem.c) && compare(dot(problem.c, x), dot(rows.map(r => r.b), y)) === 0;
    }
    case 'lp-unbounded': {
      const x = vector(cert.x, n);
      const ray = vector(cert.ray, n);
      const direction = r => {
        const t = dot(r.a, ray);
        return r.op === '=' ? sign(t) === 0 : r.op === '<=' ? sign(t) <= 0 : sign(t) >= 0;
      };
      return rows.every(r => holds(r, x)) && rows.every(direction) && sign(dot(problem.c, ray)) < 0;
    }
    case 'lp-infeasible': {
      if (!Array.isArray(cert.u) || !Array.isArray(cert.rows) || cert.u.length !== cert.rows.length) return false;
      const full = rows.map(() => ZERO);
      const seen = new Set();
      cert.rows.forEach((ref, k) => {
        if (!ref || !Number.isInteger(ref.row) || ref.row < 0 || ref.row >= rows.length || seen.has(ref.row) || 'var' in ref) throw new Unsupported('row reference');
        seen.add(ref.row);
        full[ref.row] = parseRational(cert.u[k]);
      });
      const rhs = dot(rows.map(r => r.b), full);
      const refutes = (u, total) => sensible(rows, u.map(neg)) && vanishes(combination(problem, u)) && sign(total) < 0;
      return refutes(full, rhs) || refutes(full.map(neg), neg(rhs));
    }
    default:
      return false;
  }
}

function agrees(M, R, cert) {
  if (cert.kind === 'milp' && (R.status === 'infeasible') !== (cert.x === null)) return false;
  if (cert.kind === 'lp-infeasible' || R.status === 'infeasible') return true;
  if (!Array.isArray(R.x) && !(R.x instanceof Float64Array)) return false;
  if (R.x.length !== M.unk.length || cert.x.length !== M.unk.length) return false;
  return cert.x.every((text, j) => {
    const v = fromDouble(R.x[j]);
    return compare(abs(sub(v, parseRational(text))), mul(AGREE, add(ONE, abs(v)))) <= 0;
  });
}

function accepts(certificate, M, R) {
  if (!certificate || !(KINDS_OF[R.status] ?? []).includes(certificate.kind)) return false;
  try {
    return proves(problemOf(M), certificate) && agrees(M, R, certificate);
  } catch (e) {
    if (e instanceof Unsupported || e instanceof SyntaxError || e instanceof RangeError) return false;
    throw e;
  }
}

const cap = (trust, limit) => (RANK[trust] > RANK[limit] ? limit : trust);

export function certify(M, R, certificate, ctx) {
  if (BLANK.has(R.status)) {
    R.trust = null;
    return null;
  }
  const tol = M.tol.audit, sound = R.resid <= tol, linear = ctx.sheetClass === 'constant' || ctx.sheetClass === 'affine';
  let trust = 'unproven';
  if (certificate && accepts(certificate, M, R) && EXACT_KINDS.has(certificate.kind)) trust = 'exact';
  else if (certificate && accepts(certificate, M, R) && ENCLOSED_KINDS.has(certificate.kind)) trust = 'enclosed';
  else if (R.status === 'solved' && sound) trust = 'verified';
  else if (R.status === 'optimal' && sound && (ctx.completeSearch || ctx.convex)) trust = 'verified';
  else if (R.status === 'infeasible' && ctx.completeSearch && linear && ctx.crossChecked) trust = 'verified';
  else if (R.status === 'unbounded' && ctx.completeSearch && linear) trust = 'verified';
  if (ctx.budgetHit && (R.status === 'infeasible' || R.status === 'optimal')) trust = cap(trust, 'unproven');
  if (ctx.inexactInput) trust = cap(trust, 'verified');
  if (ctx.userTolOverride) trust = cap(trust, 'verified');
  if (!sound && (R.status === 'solved' || R.status === 'optimal')) trust = cap(trust, 'unproven');
  R.trust = trust;
  return trust;
}
