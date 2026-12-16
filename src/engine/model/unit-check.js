import { inferUnits, formatDim, dimEqual, unitEntry } from './units.js';

class Skip extends Error {}

export const factorOf = symbol => {
  const f = unitEntry(symbol).factor;
  if (!f.includes('/')) return Number(f);
  const [a, b] = f.split('/');
  return Number(a) / Number(b);
};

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
    if (n.t === 'call') n.args.forEach(visit);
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
  if (symbol && dimEqual(dim, unitEntry(symbol).dim)) return { unit: symbol, factor: factorOf(symbol) };
  const text = formatDim(dim);
  return text ? { unit: text, factor: 1 } : null;
}
