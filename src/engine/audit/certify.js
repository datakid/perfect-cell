const BLANK = new Set(['empty', 'calc', 'false', 'ask', 'free']);
const EXACT_KINDS = new Set(['lp-optimal', 'lp-feasible', 'lp-infeasible', 'lp-unbounded', 'milp', 'qp-kkt']);
const ENCLOSED_KINDS = new Set(['enclosure', 'gap']);
const RANK = { unproven: 1, verified: 2, enclosed: 3, exact: 4 };

class Unsupported extends Error {}

const ZERO = { n: 0n, d: 1n };
const ONE = { n: 1n, d: 1n };
const KINDS_OF = { optimal: ['lp-optimal', 'milp'], solved: ['lp-feasible', 'lp-optimal', 'milp'], infeasible: ['lp-infeasible', 'milp'], unbounded: ['lp-unbounded'] };
const MAX_REGIONS = 200000;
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
  if (!M.ints.every(j => Number.isInteger(j) && j >= 0 && j < n) || new Set(M.ints).size !== M.ints.length) throw new Unsupported('whole numbers');
  const read = affineReader(M);
  const dense = f => Array.from({ length: n }, (_, j) => f.a.get(j) ?? ZERO);
  const rows = M.cons.map(k => {
    const L = read(k.la);
    const R = read(k.ra);
    const a = dense(L).map((v, j) => sub(v, dense(R)[j]));
    return { a, op: OPERATOR[k.op], b: sub(R.c, L.c) };
  });
  const goal = M.obj ? dense(read(M.obj.ast)).map(v => (M.obj.sign > 0 ? v : neg(v))) : Array(n).fill(ZERO);
  return { n, rows, c: goal, ints: M.ints };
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

const unitRow = (n, j) => Array.from({ length: n }, (_, k) => (k === j ? ONE : ZERO));

function ceilOf(q) {
  const whole = q.n / q.d;
  return q.n > 0n && whole * q.d !== q.n ? whole + 1n : whole;
}

function floorOf(q) {
  const whole = q.n / q.d;
  return q.n < 0n && whole * q.d !== q.n ? whole - 1n : whole;
}

function boxOf(problem, bounds) {
  const rows = [];
  const box = problem.ints.map(() => [null, null]);
  for (const b of bounds) {
    if (!b || typeof b !== 'object') throw new Unsupported('bound');
    const k = problem.ints.indexOf(b.var);
    if (k < 0 || (b.side !== 'lo' && b.side !== 'hi')) throw new Unsupported('bound');
    const value = parseRational(b.value);
    rows.push({ a: unitRow(problem.n, b.var), op: b.side === 'lo' ? '>=' : '<=', b: value });
    if (b.side === 'lo') box[k][0] = box[k][0] === null || ceilOf(value) > box[k][0] ? ceilOf(value) : box[k][0];
    else box[k][1] = box[k][1] === null || floorOf(value) < box[k][1] ? floorOf(value) : box[k][1];
  }
  return { rows, box };
}

function covers(boxes, k) {
  let steps = 0;
  const emptyBox = r => r.some(([lo, hi]) => lo !== null && hi !== null && lo > hi);
  const meet = (a, b) => a.map(([lo, hi], i) => [lo === null ? b[i][0] : b[i][0] === null || lo > b[i][0] ? lo : b[i][0], hi === null ? b[i][1] : b[i][1] === null || hi < b[i][1] ? hi : b[i][1]]);
  const inside = (b, r) => r.every(([lo, hi], i) => (b[i][0] === null || (lo !== null && b[i][0] <= lo)) && (b[i][1] === null || (hi !== null && hi <= b[i][1])));
  const part = (r, i, lo, hi) => r.map((v, at) => (at === i ? [lo, hi] : v));
  const cuts = (b, r) => r.flatMap(([lo, hi], i) => [
    ...(b[i][0] !== null && (lo === null || b[i][0] > lo) ? [[part(r, i, lo, b[i][0] - 1n), part(r, i, b[i][0], hi)]] : []),
    ...(b[i][1] !== null && (hi === null || b[i][1] < hi) ? [[part(r, i, lo, b[i][1]), part(r, i, b[i][1] + 1n, hi)]] : [])
  ]);
  const rec = region => {
    if (++steps > MAX_REGIONS) throw new Unsupported('too many regions');
    const hits = boxes.filter(b => !emptyBox(meet(b, region)));
    if (hits.length === 0) return false;
    if (hits.some(b => inside(b, region))) return true;
    const [left, right] = cuts(hits[0], region)[0];
    return rec(left) && rec(right);
  };
  return rec(Array.from({ length: k }, () => [null, null]));
}

function milpProof(problem, cert) {
  const { n, rows, ints } = problem;
  const point = cert.x === null ? null : vector(cert.x, n);
  if (point && !(rows.every(r => holds(r, point)) && ints.every(j => point[j].d === 1n))) return false;
  if (point && vanishes(problem.c)) return true;
  if (!Array.isArray(cert.leaves)) return false;
  const value = point ? dot(problem.c, point) : null;
  const boxes = [];
  for (const leaf of cert.leaves) {
    if (!leaf || !Array.isArray(leaf.bounds) || !leaf.cert) return false;
    const { rows: extra, box } = boxOf(problem, leaf.bounds);
    const here = { ...problem, rows: [...rows, ...extra] };
    if (leaf.cert.kind === 'lp-infeasible') {
      if (!proveLP(here, leaf.cert)) return false;
    } else if (leaf.cert.kind === 'lp-optimal') {
      if (value === null || !proveLP(here, leaf.cert) || compare(dot(problem.c, vector(leaf.cert.x, n)), value) < 0) return false;
    } else return false;
    boxes.push(box);
  }
  return covers(boxes, ints.length);
}

function proveLP(problem, cert) {
  const { rows, n } = problem;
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

function proves(problem, cert) {
  if (cert.kind === 'milp') return milpProof(problem, cert);
  return problem.ints.length === 0 && proveLP(problem, cert);
}

function agrees(M, R, cert) {
  if (cert.kind === 'lp-infeasible' || cert.x === null) return true;
  if (!Array.isArray(R.x) && !(R.x instanceof Float64Array)) return false;
  if (R.x.length !== M.unk.length || cert.x.length !== M.unk.length) return false;
  return cert.x.every((text, j) => {
    const v = fromDouble(R.x[j]);
    return compare(abs(sub(v, parseRational(text))), mul(AGREE, add(ONE, abs(v)))) <= 0;
  });
}

function accepts(certificate, M, R) {
  if (!certificate || !(KINDS_OF[R.status] ?? []).includes(certificate.kind)) return false;
  if (certificate.kind === 'milp' && (certificate.x === null) !== (R.status === 'infeasible')) return false;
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
