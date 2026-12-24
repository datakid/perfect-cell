import { inferUnits, formatDim, dimEqual, unitEntry, parseUnit } from './units.js';

class Skip extends Error {}

const info = symbol => {
  const e = unitEntry(symbol);
  if (e) {
    const [a, b] = e.factor.includes('/') ? e.factor.split('/') : [e.factor, '1'];
    return { dim: e.dim, factor: Number(a) / Number(b) };
  }
  const p = parseUnit(symbol);
  return p.ok ? { dim: p.dim, factor: p.value } : null;
};

export const factorOf = symbol => info(symbol).factor;

export function checkUnits({ defs, cons, obj, unk }) {
  let seen = false;
  const fresh = [];
  const adapt = (n, inExp) => {
    switch (n.t) {
      case 'num':
        if (n.unit) {
          seen = true;
          return { t: 'unit', line: n.line, a: { t: 'num', v: 1, line: n.line }, unit: n.unit };
        }
        if (n.v === 0 && !n.date && !inExp) {
          const slot = -1 - fresh.length;
          fresh.push(slot);
          return { t: 'var', slot, line: n.line };
        }
        return { t: 'num', v: n.v, line: n.line };
      case 'konst':
        return { t: 'konst', line: n.line };
      case 'var':
        return { t: defs.has(n.slot) ? 'ref' : 'var', slot: n.slot, line: n.line };
      case 'neg':
      case 'pct':
        return { t: n.t, line: n.line, a: adapt(n.a, inExp) };
      case 'add':
      case 'sub':
      case 'mul':
      case 'div':
        return { t: n.t, line: n.line, a: adapt(n.a, inExp), b: adapt(n.b, inExp) };
      case 'pow':
        return { t: 'pow', line: n.line, a: adapt(n.a, inExp), b: adapt(n.b, true) };
      case 'call':
        return { t: 'call', fn: n.fn, line: n.line, args: n.args.map(a => adapt(a, inExp)) };
      default:
        throw new Skip();
    }
  };
  try {
    const model = {
      defs: new Map([...defs].map(([slot, d]) => [slot, { node: adapt(d.ast), line: d.line }])),
      cons: cons.map(c => ({ l: adapt(c.la), r: adapt(c.ra), line: c.line })),
      obj: obj && obj.ast ? { node: adapt(obj.ast), line: obj.line } : null
    };
    if ([...defs.values()].some(d => d.ast && d.ast.display)) seen = true;
    if (!seen) return null;
    model.unk = [...unk, ...fresh];
    return inferUnits(model);
  } catch (e) {
    if (e instanceof Skip) return null;
    throw e;
  }
}

export function literalUnit(ast) {
  const found = new Set();
  const visit = n => {
    if (n.unit) found.add(n.unit);
    if (n.t === 'call') (n.fn === 'if$' ? n.args.slice(3) : n.args).forEach(visit);
    else {
      if (n.a) visit(n.a);
      if (n.b) visit(n.b);
    }
  };
  visit(ast);
  return found.size === 1 ? [...found][0] : null;
}

export function unitView(dim, symbol) {
  if (!dim) return null;
  const given = symbol ? info(symbol) : null;
  if (given && dimEqual(dim, given.dim)) return { unit: symbol, factor: given.factor };
  const text = formatDim(dim);
  return text ? { unit: text, factor: 1 } : null;
}
