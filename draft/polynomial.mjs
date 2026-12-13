import { q, decimal, add, sub, mul, div } from './exact.mjs';

const one = q(1n), zero = q(0n), hundred = q(100n);
const scalar = v => new Map([['[]', v]]);
const variable = name => new Map([[JSON.stringify([name]), one]]);
const constant = p => p.size === 1 && p.has('[]');

export function polynomial(node, { definition = () => null, maxDegree = 2, spend = () => true } = {}) {
  const visiting = new Set(), cache = new Map();
  function bounded(v) {
    if (v.n.toString(2).length > 8192 || v.d.toString(2).length > 8192) throw new RangeError('Polynomial coefficient exceeds exact budget');
    return v;
  }
  function combine(a, b, op) {
    const out = new Map(a);
    for (const [k, v] of b) {
      if (!spend(1)) return null;
      out.set(k, bounded(op(out.get(k) ?? zero, v)));
    }
    return out;
  }
  function product(a, b) {
    const out = new Map();
    for (const [ka, va] of a) for (const [kb, vb] of b) {
      if (!spend(1)) return null;
      const vars = [...JSON.parse(ka), ...JSON.parse(kb)].sort();
      if (vars.length > maxDegree) return null;
      const k = JSON.stringify(vars);
      out.set(k, bounded(add(out.get(k) ?? zero, mul(va, vb))));
    }
    return out;
  }
  function walk(n) {
    if (!spend(1)) return null;
    if (n.kind === 'number') return scalar(decimal(n.raw));
    if (n.kind === 'group') return walk(n.arg);
    if (n.kind === 'name') {
      if (cache.has(n.name)) return cache.get(n.name);
      const def = definition(n.name);
      if (!def) return variable(n.name);
      if (visiting.has(n.name)) return null;
      visiting.add(n.name);
      const value = walk(def);
      visiting.delete(n.name);
      cache.set(n.name, value);
      return value;
    }
    if (n.kind === 'unary') {
      const a = walk(n.arg);
      if (!a) return null;
      switch (n.op) {
        case '+': return a;
        case '-': return product(a, scalar(q(-1n)));
        case '%': return product(a, scalar(div(one, hundred)));
        default: return null;
      }
    }
    if (n.kind !== 'binary') return null;
    const a = walk(n.left), b = walk(n.right);
    if (!a || !b) return null;
    switch (n.op) {
      case '+': return combine(a, b, add);
      case '-': return combine(a, b, sub);
      case '*': return product(a, b);
      case '/': {
        const r = b.get('[]');
        return constant(b) && r.n !== 0n ? product(a, scalar(div(one, r))) : null;
      }
      case '^': {
        const e = b.get('[]');
        if (!constant(b) || e.d !== 1n || e.n < 0n || e.n > BigInt(maxDegree)) return null;
        let out = scalar(one);
        for (let i = 0n; i < e.n; i++) if (!(out = product(out, a))) return null;
        return out;
      }
      default: return null;
    }
  }
  return walk(node);
}
