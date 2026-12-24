export const DIMENSIONS = ['L', 'M', 'T', 'USD', 'EUR', 'GBP'];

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
const qadd = (a, b) => norm(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const qsub = (a, b) => norm(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const qmul = (a, b) => norm(a[0] * b[0], a[1] * b[1]);
const qdiv = (a, b) => {
  if (b[0] === 0n) throw new RangeError('division by zero');
  return norm(a[0] * b[1], a[1] * b[0]);
};
const qzero = a => a[0] === 0n;
const qshow = a => (a[1] === 1n ? String(a[0]) : a[0] + '/' + a[1]);
const Z = [0n, 1n];
const ONE = [1n, 1n];

function qparse(text) {
  const s = String(text).trim();
  const slash = s.indexOf('/');
  if (slash >= 0) return qdiv(qparse(s.slice(0, slash)), qparse(s.slice(slash + 1)));
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m || !(m[2] || m[3])) throw new TypeError('not a number: ' + s);
  const frac = m[3] || '', e = Number(m[4] || 0) - frac.length;
  const n = BigInt((m[2] || '0') + frac) * (m[1] === '-' ? -1n : 1n);
  return e >= 0 ? norm(n * 10n ** BigInt(e), 1n) : norm(n, 10n ** BigInt(-e));
}

function qpow(a, k) {
  let r = ONE;
  const base = k < 0 ? [a[1], a[0]] : a;
  for (let i = 0; i < Math.abs(k); i++) r = qmul(r, base);
  return r;
}

const toNumber = q => Number(q[0]) / Number(q[1]);

const vec = d => d.map(qparse);
const show = v => v.map(qshow);

export const ZERO_DIM = Object.freeze(['0', '0', '0', '0', '0', '0']);

export function dimension(exponents) {
  const out = Array(6).fill('0');
  for (const [key, value] of Object.entries(exponents)) {
    const i = DIMENSIONS.indexOf(key);
    if (i < 0) throw new RangeError('Unknown dimension ' + key);
    out[i] = qshow(qparse(value));
  }
  return out;
}

export const dimAdd = (a, b) => show(vec(a).map((x, i) => qadd(x, qparse(b[i]))));
export const dimSub = (a, b) => show(vec(a).map((x, i) => qsub(x, qparse(b[i]))));
export const dimScale = (a, k) => show(vec(a).map(x => qmul(x, qparse(k))));
export const dimEqual = (a, b) => vec(a).every((x, i) => x[0] === qparse(b[i])[0] && x[1] === qparse(b[i])[1]);
export const dimIsZero = a => vec(a).every(qzero);

const ORDER = [3, 4, 5, 1, 0, 2];
const SYMBOL = { 0: 'm', 1: 'kg', 2: 's', 3: '$', 4: '€', 5: '£' };

export function formatDim(d) {
  const v = vec(d);
  const power = (i, q) => SYMBOL[i] + (q[0] === 1n && q[1] === 1n ? '' : q[1] === 1n ? '^' + q[0] : '^(' + qshow(q) + ')');
  const positive = ORDER.filter(i => v[i][0] > 0n).map(i => power(i, v[i]));
  const negative = ORDER.filter(i => v[i][0] < 0n).map(i => '/' + power(i, qmul(v[i], [-1n, 1n])));
  if (!positive.length && !negative.length) return '';
  return (positive.length ? positive.join('*') : '1') + negative.join('');
}

const L = [1, 0, 0, 0, 0, 0], M = [0, 1, 0, 0, 0, 0], T = [0, 0, 1, 0, 0, 0];
const D = a => a.map(String);

const ROWS = [
  [['m'], 'metre', D(L), '1'], [['km'], 'kilometre', D(L), '1000'], [['cm'], 'centimetre', D(L), '0.01'], [['mm'], 'millimetre', D(L), '0.001'],
  [['inch'], 'inch', D(L), '0.0254'], [['ft'], 'foot', D(L), '0.3048'], [['yd'], 'yard', D(L), '0.9144'], [['mi'], 'mile', D(L), '1609.344'],
  [['kg'], 'kilogram', D(M), '1'], [['g'], 'gram', D(M), '0.001'], [['mg'], 'milligram', D(M), '1e-6'], [['t'], 'tonne', D(M), '1000'],
  [['lb'], 'pound', D(M), '0.45359237'], [['oz'], 'ounce', D(M), '0.028349523125'],
  [['s'], 'second', D(T), '1'], [['ms'], 'millisecond', D(T), '0.001'], [['min'], 'minute', D(T), '60'], [['h', 'hr'], 'hour', D(T), '3600'],
  [['day', 'days'], 'day', D(T), '86400'], [['week', 'weeks'], 'week', D(T), '604800'],
  [['L'], 'litre', ['3', '0', '0', '0', '0', '0'], '0.001'], [['mL'], 'millilitre', ['3', '0', '0', '0', '0', '0'], '1e-6'],
  [['$', 'USD'], 'US dollar', ['0', '0', '0', '1', '0', '0'], '1'],
  [['€', 'EUR'], 'euro', ['0', '0', '0', '0', '1', '0'], '1'],
  [['£', 'GBP'], 'pound sterling', ['0', '0', '0', '0', '0', '1'], '1']
];

export const UNITS = new Map();
for (const [symbols, name, dim, factor] of ROWS) {
  const entry = Object.freeze({ symbol: symbols[0], symbols, name, dim: Object.freeze(dim), factor: qshow(qparse(factor)) });
  for (const s of symbols) UNITS.set(s, entry);
}

export function unitSymbols() {
  return [...UNITS.keys()];
}

export function unitEntry(symbol) {
  return UNITS.get(symbol) || null;
}

export function parseUnit(text) {
  const src = String(text).trim().replace(/\s*([*/])\s*/g, '$1');
  if (!src || /\s/.test(src)) return { ok: false, error: 'SYNTAX', at: 0 };
  const re = /([*/]?)([^\s*/^]+)(?:\^(-?\d+))?/y;
  let pos = 0, dim = [...vec(ZERO_DIM)], factor = ONE;
  const parts = [];
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m || (pos === 0 && m[1]) || (pos > 0 && !m[1])) return { ok: false, error: 'SYNTAX', at: pos };
    const entry = UNITS.get(m[2]);
    if (!entry) return { ok: false, error: 'UNKNOWN_UNIT', at: pos, unit: m[2] };
    const e = (m[3] === undefined ? 1 : Number(m[3])) * (m[1] === '/' ? -1 : 1);
    dim = dim.map((x, i) => qadd(x, qmul(qparse(entry.dim[i]), [BigInt(e), 1n])));
    factor = qmul(factor, qpow(qparse(entry.factor), e));
    parts.push({ symbol: entry.symbol, exponent: e });
    pos = re.lastIndex;
  }
  return { ok: true, dim: show(dim), factor: qshow(factor), value: toNumber(factor), parts };
}

export function convertFactor(from, to) {
  const a = parseUnit(from), b = parseUnit(to);
  if (!a.ok) return { ok: false, error: a.error, unit: a.unit || from };
  if (!b.ok) return { ok: false, error: b.error, unit: b.unit || to };
  if (!dimEqual(a.dim, b.dim)) return { ok: false, error: 'DIMENSION', a: formatDim(a.dim), b: formatDim(b.dim) };
  const f = qdiv(qparse(a.factor), qparse(b.factor));
  return { ok: true, factor: qshow(f), value: toNumber(f) };
}

export function createDimensionSystem() {
  let count = 0;
  const rows = new Map();

  const reduce = (terms, rhs) => {
    const t = new Map(terms);
    let r = rhs.slice();
    for (const [v, c] of [...t]) {
      if (!rows.has(v)) continue;
      const row = rows.get(v);
      t.delete(v);
      for (const [u, k] of row.terms) {
        const next = qsub(t.get(u) || Z, qmul(c, k));
        if (qzero(next)) t.delete(u); else t.set(u, next);
      }
      r = r.map((x, i) => qsub(x, qmul(c, row.rhs[i])));
    }
    return { terms: t, rhs: r };
  };

  const resolve = (terms, rhs) => {
    const t = new Map();
    for (const { v, c } of terms) {
      const next = qadd(t.get(v) || Z, qparse(c));
      if (qzero(next)) t.delete(v); else t.set(v, next);
    }
    return reduce(t, vec(rhs));
  };

  return {
    variable() {
      return count++;
    },
    equate(terms, target) {
      const { terms: t, rhs } = resolve(terms, target);
      if (!t.size) return { ok: rhs.every(qzero) };
      const pivot = Math.min(...t.keys());
      const lead = t.get(pivot);
      const row = { terms: new Map(), rhs: rhs.map(x => qdiv(x, lead)) };
      for (const [u, k] of t) if (u !== pivot) row.terms.set(u, qdiv(k, lead));
      for (const other of rows.values()) {
        if (!other.terms.has(pivot)) continue;
        const k = other.terms.get(pivot);
        other.terms.delete(pivot);
        for (const [u, c] of row.terms) {
          const next = qsub(other.terms.get(u) || Z, qmul(k, c));
          if (qzero(next)) other.terms.delete(u); else other.terms.set(u, next);
        }
        other.rhs = other.rhs.map((x, i) => qsub(x, qmul(k, row.rhs[i])));
      }
      rows.set(pivot, row);
      return { ok: true };
    },
    dimensionOf(v) {
      return rows.has(v) ? show(rows.get(v).rhs) : [...ZERO_DIM];
    },
    evaluate(terms, constant) {
      const total = vec(constant);
      for (const { v, c } of terms) {
        const d = vec(this.dimensionOf(v));
        for (let i = 0; i < 6; i++) total[i] = qadd(total[i], qmul(qparse(c), d[i]));
      }
      return show(total);
    }
  };
}

const TRANSCENDENTAL = new Set(['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'exp', 'ln', 'log']);

function constantExponent(node) {
  switch (node.t) {
    case 'num':
      return Number.isFinite(node.v) ? qparse(String(node.v)) : null;
    case 'neg': {
      const a = constantExponent(node.a);
      return a && qsub(Z, a);
    }
    case 'add':
    case 'sub':
    case 'mul':
    case 'div': {
      const a = constantExponent(node.a), b = constantExponent(node.b);
      if (!a || !b) return null;
      if (node.t === 'div') return qzero(b) ? null : qdiv(a, b);
      return { add: qadd, sub: qsub, mul: qmul }[node.t](a, b);
    }
    default:
      return null;
  }
}

export function inferUnits(model) {
  const sys = createDimensionSystem();
  const ids = new Map(model.unk.map(slot => [slot, sys.variable()]));
  const forms = new Map();
  let failure = null;

  const form = (terms, constant) => ({ terms, constant });
  const constantForm = constant => form([], constant);
  const add = (a, b) => form([...a.terms, ...b.terms], dimAdd(a.constant, b.constant));
  const sub = (a, b) => form([...a.terms, ...b.terms.map(t => ({ v: t.v, c: qshow(qsub(Z, qparse(t.c))) }))], dimSub(a.constant, b.constant));
  const scale = (a, k) => form(a.terms.map(t => ({ v: t.v, c: qshow(qmul(qparse(t.c), k)) })), dimScale(a.constant, qshow(k)));
  const show2 = f => formatDim(sys.evaluate(f.terms, f.constant));

  const demand = (f, line, code, extra) => {
    const r = sys.equate(f.terms, dimScale(f.constant, '-1'));
    if (!r.ok && !failure) failure = { code, line, ...extra };
    return r.ok;
  };

  const same = (a, b, line) => {
    const d = sub(a, b);
    const r = sys.equate(d.terms, dimScale(d.constant, '-1'));
    if (!r.ok && !failure) failure = { code: 'E_UNIT_MISMATCH', line, a: show2(a), b: show2(b) };
    return r.ok;
  };

  const checks = [];
  const recordPower = (scaled, base, line) => checks.push({ scaled, base, line });

  const walk = node => {
    switch (node.t) {
      case 'num':
      case 'konst':
        return constantForm([...ZERO_DIM]);
      case 'date':
        return constantForm(dimension({ T: 1 }));
      case 'var':
        return form([{ v: ids.get(node.slot), c: '1' }], [...ZERO_DIM]);
      case 'ref': {
        if (!forms.has(node.slot)) forms.set(node.slot, walk(model.defs.get(node.slot).node));
        return forms.get(node.slot);
      }
      case 'neg':
      case 'pct':
        return walk(node.a);
      case 'add':
      case 'sub': {
        const a = walk(node.a), b = walk(node.b);
        same(a, b, node.line);
        return a;
      }
      case 'mul':
        return add(walk(node.a), walk(node.b));
      case 'div':
        return sub(walk(node.a), walk(node.b));
      case 'pow': {
        const a = walk(node.a), k = constantExponent(node.b);
        if (!k) {
          const b = walk(node.b);
          demand(a, node.line, 'E_UNIT_POWER', { dim: show2(a) });
          demand(b, node.line, 'E_UNIT_POWER', { dim: show2(b) });
          return constantForm([...ZERO_DIM]);
        }
        const scaled = scale(a, k);
        recordPower(scaled, a, node.line);
        return scaled;
      }
      case 'call': {
        const args = node.args.map(walk);
        if (TRANSCENDENTAL.has(node.fn)) {
          demand(args[0], node.line, 'E_UNIT_FUNCTION', { fn: node.fn, dim: show2(args[0]) });
          return constantForm([...ZERO_DIM]);
        }
        if (node.fn === 'sqrt') {
          const scaled = scale(args[0], [1n, 2n]);
          recordPower(scaled, args[0], node.line);
          return scaled;
        }
        if (node.fn === 'sign') return constantForm([...ZERO_DIM]);
        if (node.fn === 'if$') {
          same(args[1], args[2], node.line);
          same(args[3], args[4], node.line);
          return args[3];
        }
        for (let i = 1; i < args.length; i++) same(args[0], args[i], node.line);
        return args[0];
      }
      case 'unit': {
        const a = walk(node.a);
        demand(a, node.line, 'E_UNIT_MISMATCH', { a: show2(a), b: '' });
        const u = parseUnit(node.unit);
        return constantForm(u.ok ? u.dim : [...ZERO_DIM]);
      }
      case 'conv': {
        const a = walk(node.a), u = parseUnit(node.unit);
        const target = constantForm(u.ok ? u.dim : [...ZERO_DIM]);
        same(a, target, node.line);
        return target;
      }
      case 'if': {
        same(walk(node.l), walk(node.r), node.line);
        const a = walk(node.a), b = walk(node.b);
        same(a, b, node.line);
        return a;
      }
      case 'name':
        throw new Error('Unresolved name ' + node.raw);
      default:
        throw new Error('Unsupported node ' + node.t);
    }
  };

  const items = [];
  for (const def of model.defs.values()) items.push({ line: def.line, run: () => walk(def.node) });
  for (const con of model.cons) items.push({ line: con.line, run: () => same(walk(con.l), walk(con.r), con.line) });
  if (model.obj) items.push({ line: model.obj.line, run: () => walk(model.obj.node) });
  items.sort((x, y) => x.line - y.line);
  for (const item of items) {
    item.run();
    if (failure) break;
  }

  if (!failure) {
    for (const c of checks) {
      if (vec(sys.evaluate(c.scaled.terms, c.scaled.constant)).some(x => x[1] !== 1n && x[1] !== 2n)) {
        failure = { code: 'E_UNIT_POWER', line: c.line, dim: show2(c.base) };
        break;
      }
    }
  }

  const dims = new Map();
  if (!failure) {
    for (const [slot, id] of ids) dims.set(slot, sys.dimensionOf(id));
    for (const [slot, def] of model.defs) {
      const f = forms.get(slot) || walk(def.node);
      dims.set(slot, sys.evaluate(f.terms, f.constant));
    }
  }
  return { dims, error: failure };
}
