import { Q } from '../num/rational.js';
import { classOf } from '../classify/classify.js';
import { exactValue } from './affine.js';

const ONE = Q.from(1);
const MINUS = Q.from(-1);

const form = (c0, lin = new Map(), quad = new Map()) => ({ c0, lin, quad });
const scaleMap = (m, k) => new Map([...m].map(([key, v]) => [key, Q.mul(v, k)]));
const scale = (f, k) => form(Q.mul(f.c0, k), scaleMap(f.lin, k), scaleMap(f.quad, k));

function merge(a, b, k) {
  const out = new Map(a);
  for (const [key, v] of b) {
    const t = Q.mul(v, k);
    out.set(key, out.has(key) ? Q.add(out.get(key), t) : t);
  }
  return out;
}

const combine = (f, g, k) => form(Q.add(f.c0, Q.mul(g.c0, k)), merge(f.lin, g.lin, k), merge(f.quad, g.quad, k));
const constant = f => f.lin.size === 0 && f.quad.size === 0;

function product(f, g) {
  if (constant(f)) return scale(g, f.c0);
  if (constant(g)) return scale(f, g.c0);
  if (f.quad.size || g.quad.size) throw new RangeError('degree above two');
  const quad = new Map();
  const lin = new Map();
  const put = (m, key, v) => m.set(key, m.has(key) ? Q.add(m.get(key), v) : v);
  for (const [i, u] of f.lin) for (const [j, v] of g.lin) put(quad, i <= j ? i + ',' + j : j + ',' + i, Q.mul(u, v));
  for (const [i, u] of f.lin) put(lin, i, Q.mul(u, g.c0));
  for (const [j, v] of g.lin) put(lin, j, Q.mul(v, f.c0));
  return form(Q.mul(f.c0, g.c0), lin, quad);
}

export function quadExact(n, ctx) {
  ctx.exact ??= { forms: new Map(), values: new Map(), inexact: false };
  ctx.quadForms ??= new Map();
  if (classOf(n, ctx) === 'constant') return form(exactValue(n, ctx));
  switch (n.t) {
    case 'var':
    case 'ref': {
      const d = ctx.defs.get(n.slot);
      if (!d) return form(Q.from(0), new Map([[ctx.unkIndex.get(n.slot), ONE]]));
      if (!ctx.quadForms.has(n.slot)) ctx.quadForms.set(n.slot, quadExact(d.ast, ctx));
      return ctx.quadForms.get(n.slot);
    }
    case 'neg':
      return scale(quadExact(n.a, ctx), MINUS);
    case 'pct':
      return scale(quadExact(n.a, ctx), Q.div(ONE, Q.from(100)));
    case 'add':
      return combine(quadExact(n.a, ctx), quadExact(n.b, ctx), ONE);
    case 'sub':
      return combine(quadExact(n.a, ctx), quadExact(n.b, ctx), MINUS);
    case 'mul':
      return product(quadExact(n.a, ctx), quadExact(n.b, ctx));
    case 'div': {
      const g = quadExact(n.b, ctx);
      if (!constant(g)) throw new RangeError('division by an unknown');
      return scale(quadExact(n.a, ctx), Q.div(ONE, g.c0));
    }
    case 'pow': {
      const k = exactValue(n.b, ctx);
      if (!Q.isInt(k)) throw new RangeError('power');
      const times = Number(k.n);
      const base = quadExact(n.a, ctx);
      if (times === 0) return form(ONE);
      if (times === 1) return base;
      if (times === 2) return product(base, base);
      throw new RangeError('power above two');
    }
    default:
      throw new RangeError('not quadratic: ' + n.t);
  }
}
