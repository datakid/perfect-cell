import { FN } from '../constants.js';
import { node } from './ast.js';

const KNOWN = new Set(['+', '-', '*', '/', '^', '%', '(', ')', ',', '=', '<', '>', '?', '<=', '>=', '=<', '=>', '==']);
const MULTI = new Set(['min', 'max', 'if$']);

export class ParseError extends Error {
  constructor(code, s, args = {}) {
    super(code);
    this.code = code;
    this.s = s;
    this.args = args;
  }
}

function parseTokens(tokens, line = 0) {
  let p = 0;
  const end = tokens.length ? tokens[tokens.length - 1].to : 0;
  const op = (k, v) => k && k.t === 'op' && k.v === v;
  const eat = v => op(tokens[p], v) && ++p;
  const shown = k => (k.phrase ? k.raw : k.text);
  const fail = k => {
    if (!k) throw new ParseError('E_UNFINISHED', [end, end]);
    if (op(k, ')')) throw new ParseError('E_EXTRA_PAREN', [k.from, k.to], { tok: ')', empty: op(tokens[tokens.indexOf(k) - 1], '(') });
    if (k.t === 'op' && !KNOWN.has(k.v)) throw new ParseError('E_UNKNOWN_CHAR', [k.from, k.to], { c: k.v });
    throw new ParseError('E_UNEXPECTED_TOKEN', [k.from, k.to], { tok: shown(k) });
  };
  const close = () => {
    if (!eat(')')) throw new ParseError('E_MISSING_PAREN', [end, end]);
    return tokens[p - 1];
  };
  const primary = () => {
    const k = tokens[p++];
    if (!k) return fail(k);
    if (k.t === 'num' && k.badDate) throw new ParseError('E_DATE_INVALID', [k.badDate.from, k.badDate.to], { tok: k.badDate.tok, y: k.badDate.y, m: k.badDate.m, d: k.badDate.d });
    if (k.t === 'num') return node('num', [k.from, k.to], line, k.date ? { v: k.v, text: String(k.v), date: true } : { v: k.v, text: k.text });
    if (op(k, '(')) {
      const a = add();
      close();
      return a;
    }
    if (k.t === 'name') {
      const key = k.text.toLowerCase();
      if (Object.prototype.hasOwnProperty.call(FN, key) && op(tokens[p], '(')) {
        p++;
        const args = [add()];
        while (eat(',')) args.push(add());
        const last = close();
        const n = MULTI.has(key) ? args.length >= 1 : args.length === 1;
        if (!n) throw new ParseError('E_FUNCTION_ARITY', [k.from, last.to], { fn: key, n: MULTI.has(key) ? 'at least 1' : 1, got: args.length });
        return node('call', [k.from, last.to], line, { fn: key, args });
      }
      return node('name', [k.from, k.to], line, { key, raw: k.text });
    }
    return fail(k);
  };
  const postfix = () => {
    let a = primary();
    for (let k = tokens[p]; op(k, '%'); k = tokens[p]) {
      p++;
      a = node('pct', [a.s[0], k.to], line, { a });
    }
    return a;
  };
  const power = () => {
    const a = postfix();
    if (eat('^')) {
      const b = unary();
      return node('pow', [a.s[0], b.s[1]], line, { a, b });
    }
    return a;
  };
  const unary = () => {
    if (op(tokens[p], '-')) {
      const k = tokens[p++];
      const a = unary();
      return node('neg', [k.from, a.s[1]], line, { a });
    }
    eat('+');
    return power();
  };
  const term = () => {
    let a = unary();
    for (;;) {
      const k = tokens[p];
      if (!k) break;
      if (op(k, '*') || op(k, '/')) {
        p++;
        const b = unary();
        a = node(k.v === '*' ? 'mul' : 'div', [a.s[0], b.s[1]], line, k.v === '*' ? { a, b, implicit: false } : { a, b });
        continue;
      }
      const prev = tokens[p - 1];
      const joins = op(k, '(') || ((prev.t === 'num' || op(prev, ')') || op(prev, '%')) && k.t === 'name') || (op(prev, ')') && k.t === 'num');
      if (joins) {
        if (prev.t === 'num' && k.t === 'name' && /^e$/i.test(k.text) && prev.to === k.from) throw new ParseError('E_BAD_NUMBER', [prev.from, k.to], { tok: prev.raw + k.raw, why: 'exponent' });
        const callLike = op(k, '(') && prev.t === 'name' && prev.to === k.from && a.t === 'name';
        const b = power();
        a = node('mul', [a.s[0], b.s[1]], line, callLike ? { a, b, implicit: true, callLike: true } : { a, b, implicit: true, after: prev.t === 'num' ? 'num' : op(prev, ')') ? 'paren' : null });
        continue;
      }
      break;
    }
    return a;
  };
  function add() {
    let a = term();
    for (;;) {
      const k = tokens[p];
      if (op(k, '+') || op(k, '-')) {
        p++;
        const b = term();
        a = node(k.v === '+' ? 'add' : 'sub', [a.s[0], b.s[1]], line, { a, b });
      } else break;
    }
    return a;
  }
  try {
    const out = add();
    if (p < tokens.length) {
      const k = tokens[p], prev = tokens[p - 1];
      if (k.t === 'name' && prev.t === 'name') throw new ParseError('E_JOIN_WORDS', [prev.from, k.to], { a: prev.text, b: k.text });
      if (k.t === 'num' && prev.t === 'num' && prev.to === k.from) throw new ParseError('E_BAD_NUMBER', [prev.from, k.to], { tok: prev.raw + k.raw, why: 'adjacent' });
      fail(k);
    }
    return out;
  } catch (e) {
    if (e instanceof ParseError) e.consumed = p;
    throw e;
  }
}

export function parse(tokens, line = 0) {
  try {
    return parseTokens(tokens, line);
  } catch (e) {
    if (!(e instanceof ParseError)) throw e;
    let t = -1;
    for (let k = tokens.length - 2; k > 0; k--) if (tokens[k].t === 'name' && tokens[k].text.toLowerCase() === 'to') { t = k; break; }
    if (t < 0) throw e;
    const rest = tokens.slice(t + 1);
    if (rest[0].t !== 'name' || !rest.every(k => k.t === 'name' || k.t === 'num' || (k.t === 'op' && ['*', '/', '^'].includes(k.v)))) throw e;
    let out;
    try {
      out = parseTokens(tokens.slice(0, t), line);
    } catch {
      throw e;
    }
    return { ...out, display: { unit: rest.map(k => (k.t === 'op' ? k.v : k.raw)).join(''), s: [rest[0].from, rest[rest.length - 1].to] } };
  }
}
