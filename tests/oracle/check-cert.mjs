import { isPSD } from '../reference/kkt.mjs';

const gcd = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};
const norm = (n, d) => {
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1n;
  return [n / g, d / g];
};
const add = (a, b) => norm(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const sub = (a, b) => norm(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const mul = (a, b) => norm(a[0] * b[0], a[1] * b[1]);
const div = (a, b) => {
  if (b[0] === 0n) throw new RangeError('division by zero');
  return norm(a[0] * b[1], a[1] * b[0]);
};
const sign = a => (a[0] < 0n ? -1 : a[0] > 0n ? 1 : 0);
const neg = a => [-a[0], a[1]];
const ZERO = [0n, 1n];
const ONE = [1n, 1n];
const dot = (u, v) => u.reduce((s, x, i) => add(s, mul(x, v[i])), ZERO);

function parseDecimal(s) {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s.trim());
  if (!m || !(m[2] || m[3])) throw new TypeError('not a number: ' + s);
  const frac = m[3] || '', e = Number(m[4] || 0) - frac.length;
  const n = BigInt((m[2] || '0') + frac) * (m[1] === '-' ? -1n : 1n);
  return e >= 0 ? norm(n * 10n ** BigInt(e), 1n) : norm(n, 10n ** BigInt(-e));
}

function parseQ(v) {
  if (typeof v === 'number') return parseDecimal(String(v));
  const s = String(v);
  const slash = s.indexOf('/');
  return slash < 0 ? parseDecimal(s) : div(parseDecimal(s.slice(0, slash)), parseDecimal(s.slice(slash + 1)));
}

class Unsupported extends Error {}

const IDENT = /^[A-Za-z_]\w*$/;
const RELRE = /(<=|>=|=<|=>|==|=|<|>)/;
const NAMES = text => text.split(/[\s,]+/).filter(Boolean).map(n => n.toLowerCase());

function tokenize(text, powers) {
  const out = [];
  const re = powers ? /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_]\w*)|([-+*/()^]))/y : /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_]\w*)|([-+*/()]))/y;
  let pos = 0;
  while (pos < text.length) {
    re.lastIndex = pos;
    const m = re.exec(text);
    if (!m) {
      if (/^\s*$/.test(text.slice(pos))) break;
      throw new Unsupported('unsupported text: ' + text.slice(pos).trim().slice(0, 20));
    }
    out.push(m[1] !== undefined ? { t: 'num', v: parseDecimal(m[1]), raw: m[1] } : m[2] !== undefined ? { t: 'name', v: m[2].toLowerCase() } : { t: 'op', v: m[3] });
    pos = re.lastIndex;
  }
  return out;
}

function parseExpression(text, slot, powers = false) {
  const tokens = tokenize(text, powers);
  let i = 0;
  const peek = () => tokens[i];
  const take = () => tokens[i++];
  const expression = () => {
    let a = term();
    while (peek() && peek().t === 'op' && (peek().v === '+' || peek().v === '-')) a = { t: take().v === '+' ? 'add' : 'sub', a, b: term() };
    return a;
  };
  const term = () => {
    let a = unary();
    while (peek() && peek().t === 'op' && (peek().v === '*' || peek().v === '/')) a = { t: take().v === '*' ? 'mul' : 'div', a, b: unary() };
    return a;
  };
  const unary = () => {
    const p = peek();
    if (p && p.t === 'op' && (p.v === '-' || p.v === '+')) {
      take();
      const a = unary();
      return p.v === '-' ? { t: 'neg', a } : a;
    }
    return power();
  };
  const power = () => {
    const a = primary();
    if (!powers || !peek() || peek().t !== 'op' || peek().v !== '^') return a;
    take();
    let s = 1;
    if (peek() && peek().t === 'op' && (peek().v === '-' || peek().v === '+')) s = take().v === '-' ? -1 : 1;
    const e = take();
    if (!e || e.t !== 'num' || e.v[1] !== 1n || e.v[0] > 12n) throw new Unsupported('a power must be a whole number up to 12');
    return { t: 'pow', a, n: Number(e.v[0]) * s };
  };
  const primary = () => {
    const p = take();
    if (!p) throw new Unsupported('expression ends early');
    if (p.t === 'num') return { t: 'num', v: p.v };
    if (p.t === 'name') {
      slot(p.v);
      return { t: 'name', v: p.v };
    }
    if (p.v === '(') {
      const e = expression();
      const close = take();
      if (!close || close.v !== ')') throw new Unsupported('missing )');
      return e;
    }
    throw new Unsupported('unexpected ' + p.v);
  };
  const ast = expression();
  if (i < tokens.length) throw new Unsupported('unexpected ' + (tokens[i].raw || tokens[i].v));
  return ast;
}

function prepare(raw) {
  let t = raw.replace(/(#|\/\/).*$/, '').trim();
  if (!t) return { k: 'none' };
  if (/^tolerance\s+\S+$/i.test(t)) return { k: 'none' };
  t = t.replace(/[≤⩽]/g, '<=').replace(/[≥⩾]/g, '>=').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-');
  if (/^(?:vary|change|adjust|find|solve for|solve|what is|what are|unknowns?)\b/i.test(t) || /\s(?:by changing|by varying|by adjusting|changing|varying|adjusting)\s/i.test(t) || /\?/.test(t)) throw new Unsupported('unknown-choice lines are not checked');
  let m = t.match(/^(?:integers?|whole)\s+([a-z_][\w\s,]*)$/i) || t.match(/^([a-z_][\w\s,]*?)\s+(?:is|are)\s+(?:an?\s+)?(?:integers?|whole(?:\s+numbers?)?)$/i);
  if (m) return { k: 'int', names: NAMES(m[1]) };
  t = t.replace(/^(.+?)\s+(?:is\s+|are\s+)?between\s+(.+?)\s+and\s+(.+)$/i, '$2 <= $1 <= $3');
  m = t.match(/^(maximi[sz]e|minimi[sz]e|max|min)\s+(?!\()(.+)$/i);
  if (m) return { k: 'obj', dir: /^ma/i.test(m[1]) ? -1 : 1, t: m[2] };
  return { k: 'rel', t };
}

function affineOf(ast, resolve) {
  const form = (terms, c) => ({ terms, c });
  const go = n => {
    switch (n.t) {
      case 'num': return form(new Map(), n.v);
      case 'name': return resolve(n.v);
      case 'neg': {
        const a = go(n.a);
        return form(new Map([...a.terms].map(([k, v]) => [k, neg(v)])), neg(a.c));
      }
      case 'add':
      case 'sub': {
        const a = go(n.a), b = go(n.b);
        const terms = new Map(a.terms);
        for (const [k, v] of b.terms) terms.set(k, add(terms.get(k) || ZERO, n.t === 'add' ? v : neg(v)));
        return form(terms, n.t === 'add' ? add(a.c, b.c) : sub(a.c, b.c));
      }
      case 'mul': {
        const a = go(n.a), b = go(n.b);
        const scale = (f, k) => form(new Map([...f.terms].map(([j, v]) => [j, mul(v, k)])), mul(f.c, k));
        if (!a.terms.size || [...a.terms.values()].every(v => sign(v) === 0)) return scale(b, a.c);
        if (!b.terms.size || [...b.terms.values()].every(v => sign(v) === 0)) return scale(a, b.c);
        throw new Unsupported('product of two unknown expressions');
      }
      case 'div': {
        const a = go(n.a), b = go(n.b);
        if ([...b.terms.values()].some(v => sign(v) !== 0)) throw new Unsupported('division by an unknown expression');
        if (sign(b.c) === 0) throw new Unsupported('division by zero');
        return form(new Map([...a.terms].map(([j, v]) => [j, div(v, b.c)])), div(a.c, b.c));
      }
      default: throw new Unsupported('bad node');
    }
  };
  return go(ast);
}

function parseSheet(text, powers) {
  const lines = text.split('\n').map(prepare);
  const names = [], index = new Map(), defs = new Map(), items = [], ints = new Set();
  const slot = name => {
    if (!index.has(name)) {
      index.set(name, names.length);
      names.push(name);
    }
    return index.get(name);
  };
  for (const p of lines) {
    if (p.k === 'none') continue;
    if (p.k === 'int') {
      p.names.forEach(n => ints.add(slot(n)));
      continue;
    }
    if (p.k === 'obj') {
      if (RELRE.test(p.t)) throw new Unsupported('goal with a relation');
      items.push({ k: 'obj', dir: p.dir, ast: parseExpression(p.t, slot, powers) });
      continue;
    }
    const parts = p.t.split(RELRE);
    if (parts.length === 1) {
      parseExpression(p.t, slot, powers);
      continue;
    }
    if (parts.length === 3 && /^=+$/.test(parts[1]) && IDENT.test(parts[0].trim())) {
      const key = parts[0].trim().toLowerCase();
      const rhs = parseExpression(parts[2], slot, powers);
      const s = slot(key);
      if (!defs.has(s)) {
        defs.set(s, rhs);
        continue;
      }
    }
    const asts = parts.filter((_, j) => j % 2 === 0).map(x => parseExpression(x, slot, powers));
    const ops = [], stricts = [];
    for (let j = 1; j < parts.length; j += 2) {
      const o = parts[j].replace(/=/g, '');
      ops.push(o === '<' ? '<=' : o === '>' ? '>=' : '=');
      stricts.push(parts[j] === '<' || parts[j] === '>');
    }
    items.push({ k: 'rel', asts, ops, stricts });
  }
  const unknown = names.map((_, s) => s).filter(s => !defs.has(s));
  if (!unknown.length) throw new Unsupported('no unknowns (auto-free is not checked)');
  const column = new Map(unknown.map((s, i) => [s, i]));
  return { names, index, defs, items, ints, unknown, column };
}

export function analyseSheet(text) {
  try {
    return affineModel(parseSheet(text, false), true);
  } catch (error) {
    if (error instanceof Unsupported) return { ok: false, unsupported: true, reason: error.message };
    throw error;
  }
}

function affineModel(parsed, withObjective) {
  const { names, index, defs, items, ints, unknown, column } = parsed;
  const n = unknown.length, memo = new Map(), state = new Map();
  const unit = j => ({ terms: new Map([[j, ONE]]), c: ZERO });
  const resolve = name => {
    const s = index.get(name);
    if (!defs.has(s)) return unit(column.get(s));
    if (state.get(s) === 1) throw new Unsupported('circular definition');
    if (!memo.has(s)) {
      state.set(s, 1);
      memo.set(s, affineOf(defs.get(s), resolve));
      state.set(s, 2);
    }
    return memo.get(s);
  };
  const vector = f => Array.from({ length: n }, (_, j) => f.terms.get(j) || ZERO);
  const rows = [];
  let c = Array(n).fill(ZERO), goal = false, constant = ZERO;
  for (const item of items) {
    if (item.k === 'obj') {
      if (!withObjective) continue;
      const f = affineOf(item.ast, resolve);
      const sgn = item.dir === 1 ? ONE : neg(ONE);
      c = vector(f).map(v => mul(v, sgn));
      constant = mul(f.c, sgn);
      goal = true;
      continue;
    }
    const fs = item.asts.map(a => affineOf(a, resolve));
    item.ops.forEach((op, j) => {
      const l = fs[j], r = fs[j + 1];
      const terms = new Map(l.terms);
      for (const [k, v] of r.terms) terms.set(k, sub(terms.get(k) || ZERO, v));
      rows.push({ a: vector({ terms }), op, b: neg(sub(l.c, r.c)) });
    });
  }
  return { ok: true, names: unknown.map(s => names[s]), n, rows, c, constant, goal, ints: unknown.map((s, i) => (ints.has(s) ? i : -1)).filter(i => i >= 0) };
}

const ok = () => ({ ok: true });
const fail = reason => ({ ok: false, reason });

function vectorOf(list, n, label) {
  if (!Array.isArray(list) || list.length !== n) throw new TypeError(label + ' must have ' + n + ' entries');
  return list.map(parseQ);
}

function bounded(bounds, n) {
  const lo = Array(n).fill(null), hi = Array(n).fill(null);
  if (bounds) {
    for (let j = 0; j < n; j++) {
      if (bounds.lo && bounds.lo[j] != null) lo[j] = parseQ(bounds.lo[j]);
      if (bounds.hi && bounds.hi[j] != null) hi[j] = parseQ(bounds.hi[j]);
    }
  }
  return { lo, hi };
}

function primalFeasible(model, x, box) {
  for (let i = 0; i < model.rows.length; i++) {
    const r = model.rows[i], s = sign(sub(dot(r.a, x), r.b));
    if (r.op === '=' ? s !== 0 : r.op === '<=' ? s > 0 : s < 0) return 'row ' + i + ' is violated';
  }
  for (let j = 0; j < model.n; j++) {
    if (box.lo[j] && sign(sub(x[j], box.lo[j])) < 0) return 'x[' + j + '] is below its lower bound';
    if (box.hi[j] && sign(sub(x[j], box.hi[j])) > 0) return 'x[' + j + '] is above its upper bound';
  }
  return null;
}

function dualBound(model, y, box) {
  if (y.length !== model.rows.length) return { error: 'y must have one entry per row' };
  for (let i = 0; i < y.length; i++) {
    const op = model.rows[i].op, s = sign(y[i]);
    if (op === '>=' && s < 0) return { error: 'y[' + i + '] must not be negative for a >= row' };
    if (op === '<=' && s > 0) return { error: 'y[' + i + '] must not be positive for a <= row' };
  }
  let value = ZERO;
  for (let i = 0; i < y.length; i++) value = add(value, mul(y[i], model.rows[i].b));
  for (let j = 0; j < model.n; j++) {
    let d = model.c[j];
    for (let i = 0; i < y.length; i++) d = sub(d, mul(y[i], model.rows[i].a[j]));
    const s = sign(d);
    if (s > 0) {
      if (!box.lo[j]) return { error: 'reduced cost of x[' + j + '] is positive but it has no lower bound' };
      value = add(value, mul(d, box.lo[j]));
    } else if (s < 0) {
      if (!box.hi[j]) return { error: 'reduced cost of x[' + j + '] is negative but it has no upper bound' };
      value = add(value, mul(d, box.hi[j]));
    }
  }
  return { value };
}

function resolveRows(model, refs, box) {
  return refs.map(ref => {
    if (ref && ref.row !== undefined) {
      const r = model.rows[ref.row];
      if (!r) throw new RangeError('no row ' + ref.row);
      return r;
    }
    if (ref && ref.var !== undefined && (ref.side === 'lo' || ref.side === 'hi')) {
      const j = ref.var, e = Array.from({ length: model.n }, (_, k) => (k === j ? ONE : ZERO));
      const b = ref.side === 'lo' ? box.lo[j] : box.hi[j];
      if (!b) throw new RangeError('x[' + j + '] has no ' + ref.side + ' bound here');
      return { a: e, op: ref.side === 'lo' ? '>=' : '<=', b };
    }
    throw new TypeError('bad row reference');
  });
}

function checkInfeasible(model, cert, box) {
  if (!Array.isArray(cert.u) || !Array.isArray(cert.rows)) return fail('u and rows are missing');
  const refs = cert.rows, u = cert.u.map(parseQ);
  if (!Array.isArray(refs) || refs.length !== u.length || !u.length) return fail('u and rows must have the same positive length');
  const rows = resolveRows(model, refs, box);
  let total = Array(model.n).fill(ZERO), bsum = ZERO;
  rows.forEach((r, k) => {
    total = total.map((t, j) => add(t, mul(u[k], r.a[j])));
    bsum = add(bsum, mul(u[k], r.b));
  });
  if (total.some(t => sign(t) !== 0)) return fail('the combination does not cancel the unknowns');
  const compatible = flip => rows.every((r, k) => {
    const s = sign(u[k]) * flip;
    return r.op === '=' ? true : r.op === '>=' ? s >= 0 : s <= 0;
  });
  if (compatible(1) && sign(bsum) > 0) return ok();
  if (compatible(-1) && sign(bsum) < 0) return ok();
  return fail('the multipliers do not prove a contradiction');
}

function checkUnbounded(model, cert, box) {
  const x = vectorOf(cert.x, model.n, 'x'), ray = vectorOf(cert.ray, model.n, 'ray');
  const bad = primalFeasible(model, x, box);
  if (bad) return fail('the start point is infeasible: ' + bad);
  for (let i = 0; i < model.rows.length; i++) {
    const r = model.rows[i], s = sign(dot(r.a, ray));
    if (r.op === '=' ? s !== 0 : r.op === '<=' ? s > 0 : s < 0) return fail('the ray leaves row ' + i);
  }
  return sign(dot(model.c, ray)) < 0 ? ok() : fail('the ray does not improve the objective');
}

function checkOptimal(model, cert, box, atLeast) {
  if (!Array.isArray(cert.y)) return fail('y is missing');
  const x = vectorOf(cert.x, model.n, 'x');
  const bad = primalFeasible(model, x, box);
  if (bad) return fail('x is infeasible: ' + bad);
  const dual = dualBound(model, cert.y.map(parseQ), box);
  if (dual.error) return fail(dual.error);
  const value = dot(model.c, x);
  if (sign(sub(value, dual.value)) !== 0) return fail('the primal and dual values differ');
  if (atLeast && sign(sub(value, atLeast)) < 0) return fail('the leaf optimum is below the incumbent');
  return ok();
}

function covers(leaves, m) {
  const pick = (a, b, better) => (a === null ? b : b === null ? a : better(a, b) ? a : b);
  const maxLo = (a, b) => pick(a, b, (x, y) => x > y);
  const minHi = (a, b) => pick(a, b, (x, y) => x < y);
  const empty = (lo, hi) => lo.some((v, k) => v !== null && hi[k] !== null && v > hi[k]);
  const contains = (leaf, box) => leaf.lo.every((v, k) => v === null || (box.lo[k] !== null && box.lo[k] >= v)) && leaf.hi.every((v, k) => v === null || (box.hi[k] !== null && box.hi[k] <= v));
  const meets = (leaf, box) => !empty(leaf.lo.map((v, k) => maxLo(v, box.lo[k])), leaf.hi.map((v, k) => minHi(v, box.hi[k])));
  const cut = (box, k, at, depth) => {
    const a = { lo: box.lo.slice(), hi: box.hi.slice() }, b = { lo: box.lo.slice(), hi: box.hi.slice() };
    a.hi[k] = at;
    b.lo[k] = at + 1n;
    return go(a, depth + 1) && go(b, depth + 1);
  };
  const go = (box, depth) => {
    if (leaves.some(l => contains(l, box))) return true;
    for (const leaf of leaves.filter(l => meets(l, box))) {
      for (let k = 0; k < m; k++) {
        if (leaf.hi[k] !== null && (box.hi[k] === null || leaf.hi[k] < box.hi[k])) return cut(box, k, leaf.hi[k], depth);
        if (leaf.lo[k] !== null && (box.lo[k] === null || leaf.lo[k] > box.lo[k])) return cut(box, k, leaf.lo[k] - 1n, depth);
      }
    }
    return false;
  };
  return go({ lo: Array(m).fill(null), hi: Array(m).fill(null) }, 0);
}

function floorQ(q) {
  const d = q[0] / q[1];
  return q[0] < 0n && q[0] % q[1] !== 0n ? d - 1n : d;
}

function ceilQ(q) {
  const d = q[0] / q[1];
  return q[0] > 0n && q[0] % q[1] !== 0n ? d + 1n : d;
}

function checkMilp(model, cert) {
  const incumbent = cert.x === null ? null : vectorOf(cert.x, model.n, 'x');
  let best = null;
  if (incumbent) {
    const bad = primalFeasible(model, incumbent, bounded(null, model.n));
    if (bad) return fail('the incumbent is infeasible: ' + bad);
    for (const j of model.ints) if (incumbent[j][1] !== 1n) return fail('x[' + j + '] is not whole');
    best = dot(model.c, incumbent);
  }
  if (!Array.isArray(cert.leaves) || !cert.leaves.length) return fail('no leaves');
  const leaves = [];
  for (const [k, leaf] of cert.leaves.entries()) {
    const box = bounded(leaf, model.n);
    const proof = leaf.cert;
    if (!proof) return fail('leaf ' + k + ' has no certificate');
    let r;
    try {
      if (proof.kind === 'lp-infeasible') r = checkInfeasible(model, proof, box);
      else if (proof.kind === 'lp-optimal') {
        if (!best) return fail('leaf ' + k + ' is feasible but there is no incumbent');
        r = checkOptimal(model, proof, box, best);
      } else return fail('leaf ' + k + ' has an unsupported certificate');
    } catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) return fail('leaf ' + k + ': ' + error.message);
      throw error;
    }
    if (!r.ok) return fail('leaf ' + k + ': ' + r.reason);
    leaves.push(box);
  }
  const whole = leaves.map(b => ({ lo: model.ints.map(j => (b.lo[j] === null ? null : ceilQ(b.lo[j]))), hi: model.ints.map(j => (b.hi[j] === null ? null : floorQ(b.hi[j]))) }));
  return covers(whole, model.ints.length) ? ok() : fail('the leaves do not cover every whole point');
}

class Indeterminate extends Error {}

const cmp = (a, b) => sign(sub(a, b));
const minQ = (a, b) => (cmp(a, b) <= 0 ? a : b);
const maxQ = (a, b) => (cmp(a, b) >= 0 ? a : b);
const qpow = (q, n) => {
  let r = ONE;
  for (let i = 0; i < n; i++) r = mul(r, q);
  return r;
};
const iadd = (a, b) => [add(a[0], b[0]), add(a[1], b[1])];
const isub = (a, b) => [sub(a[0], b[1]), sub(a[1], b[0])];
const ineg = a => [neg(a[1]), neg(a[0])];
const imul = (a, b) => {
  const p = [mul(a[0], b[0]), mul(a[0], b[1]), mul(a[1], b[0]), mul(a[1], b[1])];
  return [p.reduce(minQ), p.reduce(maxQ)];
};
const idiv = (a, b) => {
  if (sign(b[0]) <= 0 && sign(b[1]) >= 0) throw new Indeterminate('division by an interval that contains 0');
  return imul(a, [div(ONE, b[1]), div(ONE, b[0])]);
};
const ipow = (a, n) => {
  if (n === 0) return [ONE, ONE];
  if (n < 0) return idiv([ONE, ONE], ipow(a, -n));
  if (n % 2 === 1 || sign(a[0]) >= 0) return [qpow(a[0], n), qpow(a[1], n)];
  if (sign(a[1]) <= 0) return [qpow(a[1], n), qpow(a[0], n)];
  return [ZERO, maxQ(qpow(a[0], n), qpow(a[1], n))];
};

const exactAlgebra = {
  num: q => q,
  add,
  sub,
  neg,
  mul,
  div,
  pow: (a, n) => (n >= 0 ? qpow(a, n) : div(ONE, qpow(a, -n)))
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
  pow: (a, n) => {
    if (n < 0 && a !== 0) throw new Unsupported('negative power of an unknown expression');
    return a * Math.abs(n);
  }
};

const dualAlgebra = k => {
  const zero = () => Array.from({ length: k }, () => [ZERO, ZERO]);
  return {
    num: q => ({ v: [q, q], d: zero() }),
    add: (a, b) => ({ v: iadd(a.v, b.v), d: a.d.map((x, i) => iadd(x, b.d[i])) }),
    sub: (a, b) => ({ v: isub(a.v, b.v), d: a.d.map((x, i) => isub(x, b.d[i])) }),
    neg: a => ({ v: ineg(a.v), d: a.d.map(ineg) }),
    mul: (a, b) => ({ v: imul(a.v, b.v), d: a.d.map((x, i) => iadd(imul(x, b.v), imul(a.v, b.d[i]))) }),
    div: (a, b) => {
      const v = idiv(a.v, b.v);
      return { v, d: a.d.map((x, i) => idiv(isub(x, imul(v, b.d[i])), b.v)) };
    },
    pow: (a, n) => {
      if (n === 0) return { v: [ONE, ONE], d: zero() };
      const f = [[BigInt(n), 1n], [BigInt(n), 1n]];
      const slope = imul(f, ipow(a.v, n - 1));
      return { v: ipow(a.v, n), d: a.d.map(x => imul(slope, x)) };
    }
  };
};

function evaluator(parsed, algebra) {
  const { index, defs, column } = parsed;
  return (ast, inputs) => {
    const memo = new Map(), state = new Map();
    const go = node => {
      switch (node.t) {
        case 'num': return algebra.num(node.v);
        case 'name': {
          const s = index.get(node.v);
          if (!defs.has(s)) return inputs[column.get(s)];
          if (memo.has(s)) return memo.get(s);
          if (state.get(s) === 1) throw new Unsupported('circular definition');
          state.set(s, 1);
          const value = go(defs.get(s));
          state.set(s, 2);
          memo.set(s, value);
          return value;
        }
        case 'neg': return algebra.neg(go(node.a));
        case 'add': return algebra.add(go(node.a), go(node.b));
        case 'sub': return algebra.sub(go(node.a), go(node.b));
        case 'mul': return algebra.mul(go(node.a), go(node.b));
        case 'div': return algebra.div(go(node.a), go(node.b));
        case 'pow': return algebra.pow(go(node.a), node.n);
        default: throw new Unsupported('bad node');
      }
    };
    return go(ast);
  };
}

function guard(text, build) {
  try {
    return build(parseSheet(text, true));
  } catch (error) {
    if (error instanceof Unsupported) return { ok: false, unsupported: true, reason: error.message };
    throw error;
  }
}

function singleGoal(parsed, what) {
  if (parsed.ints.size) throw new Unsupported('whole-number unknowns are not checked for ' + what);
  const goals = parsed.items.filter(i => i.k === 'obj');
  if (goals.length !== 1) throw new Unsupported(what + ' needs exactly one goal');
  return goals[0];
}

function analyseQP(text) {
  return guard(text, parsed => {
    const goal = singleGoal(parsed, 'a QP certificate');
    const n = parsed.unknown.length;
    if (evaluator(parsed, degreeAlgebra)(goal.ast, Array(n).fill(1)) > 2) throw new Unsupported('the goal is not a polynomial of degree 2 or less');
    const base = affineModel(parsed, false);
    const f = evaluator(parsed, exactAlgebra);
    const sgn = goal.dir === 1 ? ONE : neg(ONE);
    const unit = (j, v) => Array.from({ length: n }, (_, i) => (i === j ? v : ZERO));
    const at = x => mul(f(goal.ast, x), sgn);
    const c0 = at(Array(n).fill(ZERO));
    const plus = Array.from({ length: n }, (_, j) => at(unit(j, ONE)));
    const minus = Array.from({ length: n }, (_, j) => at(unit(j, neg(ONE))));
    const g = plus.map((p, j) => mul(sub(p, minus[j]), [1n, 2n]));
    const H = Array.from({ length: n }, () => Array(n).fill(ZERO));
    for (let i = 0; i < n; i++) {
      H[i][i] = sub(add(plus[i], minus[i]), mul(c0, [2n, 1n]));
      for (let j = 0; j < i; j++) {
        const both = at(unit(i, ONE).map((v, k) => (k === j ? ONE : v)));
        H[i][j] = H[j][i] = add(sub(sub(both, plus[i]), plus[j]), c0);
      }
    }
    return { ...base, H, g };
  });
}

function analyseSystem(text) {
  return guard(text, parsed => {
    if (parsed.ints.size) throw new Unsupported('whole-number unknowns are not checked for an enclosure');
    if (parsed.items.some(i => i.k === 'obj')) throw new Unsupported('an enclosure is checked for equations, not for a goal');
    const equations = [];
    for (const item of parsed.items) {
      if (item.ops.some(op => op !== '=')) throw new Unsupported('an enclosure is checked for equations only');
      item.ops.forEach((_, j) => equations.push({ l: item.asts[j], r: item.asts[j + 1] }));
    }
    const n = parsed.unknown.length;
    if (equations.length !== n) throw new Unsupported('an enclosure needs as many equations as unknowns');
    return { ok: true, parsed, n, equations, names: parsed.unknown.map(s => parsed.names[s]) };
  });
}

function soloRows(parsed, goal) {
  const { index, defs, items } = parsed;
  if (goal.ast.t !== 'name' || defs.has(index.get(goal.ast.v))) return null;
  const target = index.get(goal.ast.v);
  const uses = (ast, seen = new Set()) => {
    if (!ast) return false;
    if (ast.t === 'name') {
      const s = index.get(ast.v);
      if (s === target) return true;
      if (!defs.has(s) || seen.has(s)) return false;
      seen.add(s);
      return uses(defs.get(s), seen);
    }
    return uses(ast.a, seen) || uses(ast.b, seen);
  };
  const form = new Map();
  const resolve = name => {
    const s = index.get(name);
    if (!defs.has(s)) return { terms: new Map([[s, ONE]]), c: ZERO };
    if (!form.has(s)) form.set(s, affineOf(defs.get(s), resolve));
    return form.get(s);
  };
  const lower = new Map(), upper = new Map(), rules = [];
  for (const item of items) {
    if (item.k !== 'rel') continue;
    item.ops.forEach((op, i) => rules.push({ left: item.asts[i], right: item.asts[i + 1], op, strict: item.stricts[i] }));
  }
  for (const r of rules) {
    let diff = null;
    if (r.op !== '=') {
      try {
        const a = affineOf(r.left, resolve), b = affineOf(r.right, resolve);
        const terms = new Map(a.terms);
        for (const [k, v] of b.terms) terms.set(k, sub(terms.get(k) || ZERO, v));
        diff = { terms: [...terms].filter(([, v]) => sign(v) !== 0), c: sub(a.c, b.c) };
      } catch (error) {
        if (!(error instanceof Unsupported)) throw error;
      }
    }
    if (diff && diff.terms.length === 0) continue;
    if (diff && diff.terms.length === 1) {
      const [slotId, a] = diff.terms[0];
      const limit = neg(div(diff.c, a));
      const isUpper = (sign(a) > 0) === (r.op === '<=');
      const map = isUpper ? upper : lower;
      const held = map.get(slotId);
      map.set(slotId, held === undefined ? limit : isUpper ? (cmp(limit, held) < 0 ? limit : held) : (cmp(limit, held) > 0 ? limit : held));
      continue;
    }
    const bareLeft = r.left.t === 'name' && index.get(r.left.v) === target && !uses(r.right);
    const bareRight = r.right.t === 'name' && index.get(r.right.v) === target && !uses(r.left);
    if ((uses(r.left) || uses(r.right)) && !bareLeft && !bareRight) return null;
  }
  const openSide = goal.dir === 1 ? 'hi' : 'lo';
  if (openSide === 'hi') upper.delete(target);
  else lower.delete(target);
  for (const s of parsed.unknown) {
    const needLower = !(s === target && openSide === 'lo'), needUpper = !(s === target && openSide === 'hi');
    if ((needLower && !lower.has(s)) || (needUpper && !upper.has(s))) return null;
  }
  return { lower, upper, rules, target };
}

function analyseMinimum(text) {
  return guard(text, parsed => {
    const goal = singleGoal(parsed, 'a gap certificate');
    const withRules = parsed.items.some(i => i.k === 'rel');
    const solo = withRules ? soloRows(parsed, goal) : null;
    if (withRules && !solo) throw new Unsupported('a gap certificate is checked for a goal over a box, without other rows');
    return { ok: true, parsed, n: parsed.unknown.length, goal, solo, names: parsed.unknown.map(s => parsed.names[s]) };
  });
}

const qText = q => (q[1] === 1n ? String(q[0]) : q[0] + '/' + q[1]);

function checkQP(model, cert) {
  const { n, rows, H, g } = model;
  const x = vectorOf(cert.x, n, 'x');
  const lam = vectorOf(cert.lam, rows.length, 'lam');
  if (!Array.isArray(cert.H) || cert.H.length !== n || cert.H.some(r => !Array.isArray(r) || r.length !== n)) return fail('H must be a matrix with ' + n + ' rows and columns');
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) if (cmp(parseQ(cert.H[i][j]), H[i][j]) !== 0) return fail('H differs from the sheet at (' + i + ', ' + j + ')');
  }
  if (cert.psd !== 'exact') return fail("psd must be 'exact'");
  const bad = primalFeasible(model, x, bounded(null, n));
  if (bad) return fail(bad);
  const slack = rows.map(r => sub(dot(r.a, x), r.b));
  for (let i = 0; i < rows.length; i++) {
    const op = rows[i].op, s = sign(lam[i]);
    if (op === '<=' && s > 0) return fail('lam[' + i + '] must not be positive for a <= row');
    if (op === '>=' && s < 0) return fail('lam[' + i + '] must not be negative for a >= row');
    if (s !== 0 && sign(slack[i]) !== 0) return fail('lam[' + i + '] is not zero but row ' + i + ' is not tight');
  }
  if (!Array.isArray(cert.active) || cert.active.some(i => !Number.isInteger(i) || i < 0 || i >= rows.length)) return fail('active must list row numbers');
  for (const i of cert.active) if (sign(slack[i]) !== 0) return fail('row ' + i + ' is listed as active but is not tight');
  for (let i = 0; i < rows.length; i++) {
    if (sign(lam[i]) !== 0 && rows[i].op !== '=' && !cert.active.includes(i)) return fail('row ' + i + ' has a multiplier but is not listed as active');
  }
  for (let j = 0; j < n; j++) {
    let r = add(dot(H[j], x), g[j]);
    for (let i = 0; i < rows.length; i++) r = sub(r, mul(lam[i], rows[i].a[j]));
    if (sign(r) !== 0) return fail('stationarity fails for x[' + j + ']');
  }
  if (!isPSD(H.map(r => r.map(qText)))) return fail('H is not positive semidefinite');
  return ok();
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

function checkEnclosure(model, cert) {
  const { parsed, n, equations } = model;
  if (!Array.isArray(cert.boxes) || !cert.boxes.length) return fail('boxes must be a non-empty list');
  const dual = dualAlgebra(n);
  const run = evaluator(parsed, dual);
  const system = point => equations.map(e => dual.sub(run(e.l, point), run(e.r, point)));
  const seat = ints => ints.map((v, j) => ({ v, d: Array.from({ length: n }, (_, k) => (k === j ? [ONE, ONE] : [ZERO, ZERO])) }));
  const boxes = cert.boxes.map((b, k) => {
    const lo = vectorOf(b && b.lo, n, 'box ' + k + ' lo'), hi = vectorOf(b && b.hi, n, 'box ' + k + ' hi');
    return lo.map((l, j) => [l, hi[j]]);
  });
  for (let k = 0; k < boxes.length; k++) {
    const X = boxes[k];
    if (X.some(([l, h]) => cmp(l, h) >= 0)) return fail('box ' + k + ' has no interior');
    for (let m = 0; m < k; m++) {
      if (X.every(([l, h], j) => cmp(maxQ(l, boxes[m][j][0]), minQ(h, boxes[m][j][1])) < 0)) return fail('boxes ' + m + ' and ' + k + ' overlap');
    }
    try {
      const mid = X.map(([l, h]) => mul(add(l, h), [1n, 2n]));
      const F0 = system(seat(mid.map(m => [m, m])));
      const f0 = F0.map(f => f.v[0]);
      const C = inverse(F0.map(f => f.d.map(d => d[0])));
      if (!C) return fail('the Jacobian at the midpoint of box ' + k + ' is singular');
      const J = system(seat(X)).map(f => f.d);
      for (let i = 0; i < n; i++) {
        let K = [sub(mid[i], dot(C[i], f0)), sub(mid[i], dot(C[i], f0))];
        for (let j = 0; j < n; j++) {
          let m = i === j ? [ONE, ONE] : [ZERO, ZERO];
          for (let r = 0; r < n; r++) m = isub(m, imul([C[i][r], C[i][r]], J[r][j]));
          K = iadd(K, imul(m, [sub(X[j][0], mid[j]), sub(X[j][1], mid[j])]));
        }
        if (cmp(K[0], X[i][0]) <= 0 || cmp(K[1], X[i][1]) >= 0) return fail('box ' + k + ' does not pass the Krawczyk test in x[' + i + ']');
      }
    } catch (error) {
      if (error instanceof Indeterminate) return fail('box ' + k + ': ' + error.message);
      throw error;
    }
  }
  return ok();
}

function checkGap(model, cert, options) {
  const { parsed, n, goal } = model;
  for (const key of ['lower', 'upper']) if (!((typeof cert[key] === 'number' && Number.isFinite(cert[key])) || (typeof cert[key] === 'string' && /^-?\d+(\.\d+)?(\/\d+)?$/.test(cert[key])))) return fail(key + ' must be a finite number');
  const lower = parseQ(cert.lower), upper = parseQ(cert.upper);
  if (cmp(lower, upper) > 0) return fail('lower is above upper');
  const box = cert.box;
  const lo = vectorOf(box && box.lo, n, 'box.lo'), hi = vectorOf(box && box.hi, n, 'box.hi');
  if (lo.some((l, j) => cmp(l, hi[j]) > 0)) return fail('the box is empty');
  const xu = vectorOf(cert.xUpper, n, 'xUpper');
  if (xu.some((v, j) => cmp(v, lo[j]) < 0 || cmp(v, hi[j]) > 0)) return fail('xUpper is outside the box');
  const sgn = goal.dir === 1 ? ONE : neg(ONE);
  const exact = evaluator(parsed, exactAlgebra);
  const valueAt = x => mul(exact(goal.ast, x), sgn);
  if (cmp(valueAt(xu), upper) > 0) return fail('the value at xUpper is above upper');
  if (model.solo) {
    const { lower: floorOf, upper: ceilOf, rules } = model.solo;
    for (let j = 0; j < n; j++) {
      const s = parsed.unknown[j];
      if (floorOf.has(s) && cmp(lo[j], floorOf.get(s)) > 0) return fail('the box starts above a stated lower bound of unknown ' + j);
      if (ceilOf.has(s) && cmp(hi[j], ceilOf.get(s)) < 0) return fail('the box ends below a stated upper bound of unknown ' + j);
    }
    for (const r of rules) {
      const d = sub(exact(r.left, xu), exact(r.right, xu));
      const held = r.op === '=' ? sign(d) === 0 : r.op === '<=' ? (r.strict ? sign(d) < 0 : sign(d) <= 0) : (r.strict ? sign(d) > 0 : sign(d) >= 0);
      if (!held) return fail('xUpper breaks a rule of the sheet');
    }
  }
  const interval = evaluator(parsed, dualAlgebra(0));
  const limit = options.maxBoxes || 20000;
  const stack = [lo.map((l, j) => [l, hi[j]])];
  let seen = 0;
  while (stack.length) {
    const X = stack.pop();
    if (++seen > limit) return fail('lower is not proven within ' + limit + ' boxes');
    let bound = null;
    try {
      const v = interval(goal.ast, X.map(I => ({ v: I, d: [] }))).v;
      bound = sign(sgn) > 0 ? v[0] : neg(v[1]);
    } catch (error) {
      if (!(error instanceof Indeterminate)) throw error;
    }
    if (bound !== null && cmp(bound, lower) >= 0) continue;
    const mid = X.map(([l, h]) => mul(add(l, h), [1n, 2n]));
    if (cmp(valueAt(mid), lower) < 0) return fail('the goal is below lower at a point of the box');
    let widest = 0;
    X.forEach(([l, h], j) => {
      if (cmp(sub(h, l), sub(X[widest][1], X[widest][0])) > 0) widest = j;
    });
    if (sign(sub(X[widest][1], X[widest][0])) === 0) return fail('lower is not proven at a single point of the box');
    const left = X.map(I => I.slice()), right = X.map(I => I.slice());
    left[widest][1] = mid[widest];
    right[widest][0] = mid[widest];
    stack.push(right, left);
  }
  return ok();
}

const NONLINEAR = { 'qp-kkt': analyseQP, enclosure: analyseSystem, gap: analyseMinimum };

function checkNonlinear(sheet, cert, options) {
  const model = NONLINEAR[cert.kind](sheet);
  if (!model.ok) return { ok: false, unsupported: true, reason: model.reason };
  if (options.names && (options.names.length !== model.n || options.names.some((nm, i) => nm.toLowerCase() !== model.names[i]))) {
    return fail('unknown order differs: ' + model.names.join(','));
  }
  try {
    if (cert.kind === 'qp-kkt') return checkQP(model, cert);
    if (cert.kind === 'enclosure') return checkEnclosure(model, cert);
    return checkGap(model, cert, options);
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) return fail(error.message);
    throw error;
  }
}

export function checkCertificate(sheet, cert, options = {}) {
  if (cert && Object.hasOwn(NONLINEAR, cert.kind)) return checkNonlinear(sheet, cert, options);
  const model = analyseSheet(sheet);
  if (!model.ok) return { ok: false, unsupported: true, reason: model.reason };
  if (options.names && (options.names.length !== model.n || options.names.some((nm, i) => nm.toLowerCase() !== model.names[i]))) {
    return fail('unknown order differs: ' + model.names.join(','));
  }
  try {
    const box = bounded(null, model.n);
    switch (cert.kind) {
      case 'lp-feasible': {
        const bad = primalFeasible(model, vectorOf(cert.x, model.n, 'x'), box);
        return bad ? fail(bad) : ok();
      }
      case 'lp-optimal': return checkOptimal(model, cert, box, null);
      case 'lp-infeasible': return checkInfeasible(model, cert, box);
      case 'lp-unbounded': return checkUnbounded(model, cert, box);
      case 'milp': return checkMilp(model, cert);
      default: return { ok: false, unsupported: true, reason: 'certificate kind ' + cert.kind + ' is not checked here' };
    }
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError) return fail(error.message);
    throw error;
  }
}
