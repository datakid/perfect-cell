import { Q } from '../num/rational.js';
import { ParseError } from './parser.js';
import { wrapConditions } from './conditions.js';

const AGG = new Set(['sum', 'avg', 'count', 'min', 'max']);
const LIMIT = 10000;
const RELATION = /^(<=|>=|=<|=>|==|=|<|>)$/;

class Skip extends Error {}
class ZeroDivide extends Error {}

const skip = () => {
  throw new Skip();
};
const isOp = (t, v) => !!t && t.t === 'op' && t.v === v;
const span = tokens => [tokens[0].from, tokens[tokens.length - 1].to];

function aggregate(key, items) {
  if (key === 'count') return Q.from(items.length);
  const total = items.reduce((a, b) => Q.add(a, b), Q.from(0));
  if (key === 'sum') return total;
  if (key === 'avg') return Q.div(total, Q.from(items.length));
  return items.reduce((a, b) => ((key === 'min') === (Q.cmp(b, a) < 0) ? b : a));
}

function evaluate(tokens, lists) {
  if (!tokens.length) skip();
  let p = 0;
  const fail = (code, args = {}) => {
    throw new ParseError(code, span(tokens), args);
  };
  const lift = (x, y, f) => {
    if (x.n && y.n) {
      try {
        return { n: f(x.n, y.n) };
      } catch (e) {
        if (e instanceof ZeroDivide) skip();
        throw e;
      }
    }
    if (x.l && y.l) {
      if (x.l.length !== y.l.length) fail('E_LIST_LENGTH', { a: x.l.length, b: y.l.length });
      try {
        return { l: x.l.map((v, i) => f(v, y.l[i])) };
      } catch (e) {
        if (e instanceof ZeroDivide) fail('E_LIST_DIVIDE');
        throw e;
      }
    }
    try {
      return x.l ? { l: x.l.map(v => f(v, y.n)) } : { l: y.l.map(v => f(x.n, v)) };
    } catch (e) {
      if (e instanceof ZeroDivide) fail('E_LIST_DIVIDE');
      throw e;
    }
  };
  const ops = {
    '+': Q.add,
    '-': Q.sub,
    '*': Q.mul,
    '/': (a, b) => {
      if (Q.sign(b) === 0) throw new ZeroDivide();
      return Q.div(a, b);
    },
  };
  const close = want => {
    if (!isOp(tokens[p++], want)) skip();
  };
  const atom = () => {
    const k = tokens[p++];
    if (!k) skip();
    if (k.t === 'num') {
      try {
        return { n: k.date ? Q.from(k.v) : Q.fromDecimal(k.text) };
      } catch (e) {
        if (/not a decimal/.test(e.message)) skip();
        throw e;
      }
    }
    if (k.t === 'name') {
      const key = k.text.toLowerCase();
      if (AGG.has(key) && isOp(tokens[p], '(')) {
        p++;
        const x = range();
        close(')');
        if (!x.l) skip();
        return { n: aggregate(key, x.l) };
      }
      if (lists.has(key)) return { l: lists.get(key) };
      skip();
    }
    if (isOp(k, '(')) {
      const x = range();
      close(')');
      return x;
    }
    if (isOp(k, '[')) {
      if (isOp(tokens[p], ']')) fail('E_LIST_EMPTY');
      const items = [];
      for (;;) {
        const x = range();
        if (!x.n) skip();
        items.push(x.n);
        if (isOp(tokens[p], ',')) {
          p++;
          continue;
        }
        close(']');
        break;
      }
      return { l: items };
    }
    return skip();
  };
  const unary = () => {
    if (!isOp(tokens[p], '-')) return atom();
    p++;
    const x = unary();
    return x.n ? { n: Q.neg(x.n) } : { l: x.l.map(v => Q.neg(v)) };
  };
  const term = () => {
    let x = unary();
    while (isOp(tokens[p], '*') || isOp(tokens[p], '/')) {
      const o = tokens[p++].v;
      x = lift(x, unary(), ops[o]);
    }
    return x;
  };
  const sum = () => {
    let x = term();
    while (isOp(tokens[p], '+') || isOp(tokens[p], '-')) {
      const o = tokens[p++].v;
      x = lift(x, term(), ops[o]);
    }
    return x;
  };
  const range = () => {
    const a = sum();
    if (!isOp(tokens[p], '..')) return a;
    p++;
    const b = sum();
    if (!a.n || !b.n || !Q.isInt(a.n) || !Q.isInt(b.n)) fail('E_RANGE_BAD');
    const first = Number(a.n.n);
    const last = Number(b.n.n);
    if (last < first || last - first >= LIMIT) fail('E_RANGE_BAD');
    return { l: Array.from({ length: last - first + 1 }, (_, i) => Q.from(first + i)) };
  };
  const value = range();
  if (p !== tokens.length) skip();
  return value;
}

function numberTokens(v, from, to) {
  const make = (t, x) => ({ t, v: t === 'num' ? Number(x) : x, text: String(x), raw: String(x), from, to });
  const negative = Q.sign(v) < 0;
  const mag = negative ? Q.neg(v) : v;
  const body = mag.d === 1n ? [make('num', mag.n)] : [make('op', '('), make('num', mag.n), make('op', '/'), make('num', mag.d), make('op', ')')];
  return negative || mag.d !== 1n ? [make('op', '('), ...(negative ? [make('op', '-')] : []), ...body, make('op', ')')] : body;
}

function closing(tokens, open) {
  let depth = 0;
  for (let j = open; j < tokens.length; j++) {
    if (isOp(tokens[j], '(') || isOp(tokens[j], '[')) depth++;
    else if (isOp(tokens[j], ')') || isOp(tokens[j], ']')) {
      depth--;
      if (depth === 0) return j;
    }
  }
  return -1;
}

function topComma(tokens) {
  let depth = 0;
  for (const t of tokens) {
    if (isOp(t, '(') || isOp(t, '[')) depth++;
    else if (isOp(t, ')') || isOp(t, ']')) depth--;
    else if (depth === 0 && isOp(t, ',')) return true;
  }
  return false;
}

function fold(tokens, lists) {
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.t === 'name' && AGG.has(t.text.toLowerCase()) && isOp(tokens[i + 1], '(')) {
      const j = closing(tokens, i + 1);
      const inner = j < 0 ? [] : tokens.slice(i + 2, j);
      if (j > 0 && inner.length && !topComma(inner)) {
        try {
          const x = evaluate(inner, lists);
          if (x.l) {
            out.push(...numberTokens(aggregate(t.text.toLowerCase(), x.l), t.from, tokens[j].to));
            i = j;
            continue;
          }
        } catch (e) {
          if (!(e instanceof Skip)) throw e;
        }
      }
    }
    out.push(t);
  }
  return out;
}

const isDefinition = tokens => tokens && tokens.length >= 3 && tokens[0].t === 'name' && isOp(tokens[1], '=');
const hasRelation = tokens => tokens.some(t => t.t === 'op' && RELATION.test(t.v));

function listOf(P, i, lists) {
  const tokens = P[i].tokens;
  const named = isDefinition(tokens);
  if (!named && hasRelation(tokens)) return null;
  const rest = named ? tokens.slice(2) : tokens;
  try {
    const x = evaluate(fold(rest, lists), lists);
    return x.l ? { name: named ? tokens[0].text : null, key: named ? tokens[0].text.toLowerCase() : null, items: x.l } : null;
  } catch (e) {
    if (e instanceof Skip) return null;
    if (e instanceof ParseError) {
      P[i].fail = e;
      return null;
    }
    throw e;
  }
}

const decimal = v => (v.startsWith('-') ? Q.neg(Q.fromDecimal(v.slice(1))) : Q.fromDecimal(v));

function readTable(block) {
  const names = block[0].map(h => h.toLowerCase().replace(/\s+/g, '_'));
  if (!names.every(n => /^[a-z_]\w*$/.test(n))) return null;
  const columns = [];
  names.forEach((name, c) => {
    const cells = block.slice(1).map(r => r[c]);
    if (cells.every(v => v !== undefined && /^-?(\d+\.?\d*|\.\d+)$/.test(v))) columns.push({ name, items: cells.map(decimal) });
  });
  return columns.length ? { names: columns.map(c => c.name), columns } : null;
}

export function tablesOf(lines) {
  const skip = new Set();
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes('\t')) continue;
    let j = i;
    while (j < lines.length && lines[j].includes('\t')) j++;
    const block = lines.slice(i, j).map(l => l.split('\t').map(c => c.trim()));
    const table = block.length >= 2 ? readTable(block) : null;
    if (table) {
      for (let k = i; k < j; k++) skip.add(k);
      found.push({ line: i, rows: block.length - 1, ...table });
    }
    i = j - 1;
  }
  return { skip, found };
}

export function foldLists(P, tables = { found: [] }) {
  const wrap = (p, field) => {
    if (!p[field]) return;
    try {
      p[field] = wrapConditions(p[field]);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      p.fail = p.fail || e;
    }
  };
  P.forEach(p => {
    if (p.k === 'rel') wrap(p, 'tokens');
    else if (p.k === 'obj') {
      wrap(p, 'expr');
      wrap(p, 'rel');
    } else if (p.k === 'ask') wrap(p, 'guess');
  });
  const lists = new Map();
  for (const t of tables.found) {
    for (const c of t.columns) lists.set(c.name, c.items);
    P[t.line] = { ...P[t.line], table: { names: t.names, rows: t.rows } };
  }
  const mkSet = (p, i) => {
    const t = p.tokens;
    if (!t || t.length < 5 || t[0].t !== 'name' || !t[1] || t[1].t !== 'name' || t[1].text.toLowerCase() !== 'in' || !isOp(t[2], '{') || !isOp(t[t.length - 1], '}')) return false;
    const values = [];
    let at = 3;
    for (;;) {
      const neg = isOp(t[at], '-');
      if (neg) at++;
      if (!t[at] || t[at].t !== 'num' || t[at].date) throw new ParseError('E_SET_VALUES', [t[0].from, t[t.length - 1].to]);
      values.push({ text: t[at].text, neg });
      at++;
      if (isOp(t[at], ',')) {
        at++;
        continue;
      }
      break;
    }
    if (at !== t.length - 1) throw new ParseError('E_SET_VALUES', [t[0].from, t[t.length - 1].to]);
    if (values.length > 100) throw new ParseError('E_SET_VALUES', [t[0].from, t[t.length - 1].to]);
    P[i] = { k: 'none', comment: P[i].comment, currency: P[i].currency, vary: [], varySpans: [], set: { name: t[0].text, key: t[0].text.toLowerCase(), values, from: t[0].from, to: t[t.length - 1].to } };
    return true;
  };
  P.forEach((p, i) => {
    if (p.k !== 'rel' || p.fail) return;
    try {
      mkSet(p, i);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      p.fail = e;
    }
  });
  const taken = new Set();
  let again = true;
  while (again) {
    again = false;
    P.forEach((p, i) => {
      if (p.k !== 'rel' || taken.has(i) || p.fail) return;
      const found = listOf(P, i, lists);
      if (!found || (found.key && lists.has(found.key))) return;
      if (found.key) lists.set(found.key, found.items);
      taken.add(i);
      again = again || !!found.key;
      P[i] = { k: 'none', comment: p.comment, currency: p.currency, vary: [], varySpans: [], list: { name: found.name, items: found.items } };
    });
  }
  const apply = (p, field) => {
    if (!p[field]) return;
    try {
      p[field] = fold(p[field], lists);
      const leftover = p[field].find(t => t.t === 'name' && lists.has(t.text.toLowerCase()));
      if (leftover) throw new ParseError('E_LIST_USE', [leftover.from, leftover.to], { name: leftover.text });
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      p.fail = p.fail || e;
    }
  };
  P.forEach(p => {
    if (p.k === 'rel') apply(p, 'tokens');
    else if (p.k === 'obj') {
      apply(p, 'expr');
      apply(p, 'rel');
    } else if (p.k === 'ask') apply(p, 'guess');
  });
  return P;
}
