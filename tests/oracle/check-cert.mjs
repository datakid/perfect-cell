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

function tokenize(text) {
  const out = [];
  const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_]\w*)|([-+*/()]))/y;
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

function parseExpression(text, slot) {
  const tokens = tokenize(text);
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
    return primary();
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

export function analyseSheet(text) {
  try {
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
        items.push({ k: 'obj', dir: p.dir, ast: parseExpression(p.t, slot) });
        continue;
      }
      const parts = p.t.split(RELRE);
      if (parts.length === 1) {
        parseExpression(p.t, slot);
        continue;
      }
      if (parts.length === 3 && /^=+$/.test(parts[1]) && IDENT.test(parts[0].trim())) {
        const key = parts[0].trim().toLowerCase();
        const rhs = parseExpression(parts[2], slot);
        const s = slot(key);
        if (!defs.has(s)) {
          defs.set(s, rhs);
          continue;
        }
      }
      const asts = parts.filter((_, j) => j % 2 === 0).map(x => parseExpression(x, slot));
      const ops = [];
      for (let j = 1; j < parts.length; j += 2) {
        const o = parts[j].replace(/=/g, '');
        ops.push(o === '<' ? '<=' : o === '>' ? '>=' : '=');
      }
      items.push({ k: 'rel', asts, ops });
    }
    const unknown = names.map((_, s) => s).filter(s => !defs.has(s));
    if (!unknown.length) throw new Unsupported('no unknowns (auto-free is not checked)');
    const column = new Map(unknown.map((s, i) => [s, i]));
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
  } catch (error) {
    if (error instanceof Unsupported) return { ok: false, unsupported: true, reason: error.message };
    throw error;
  }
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

export function checkCertificate(sheet, cert, options = {}) {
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
