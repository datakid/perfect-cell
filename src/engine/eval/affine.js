import { CONST } from '../constants.js';
import { Q } from '../num/rational.js';
import { classOf, rank } from '../classify/classify.js';

const scale = (f, k) => ({ c0: f.c0 * k, coef: new Map([...f.coef].map(([i, v]) => [i, v * k])) });
const shrink = (f, k) => ({ c0: f.c0 / k, coef: new Map([...f.coef].map(([i, v]) => [i, v / k])) });
const none = c0 => ({ c0, coef: new Map() });

function combine(a, b, sign) {
  const coef = new Map(a.coef);
  for (const [i, v] of b.coef) coef.set(i, coef.has(i) ? coef.get(i) + sign * v : sign * v);
  return { c0: a.c0 + sign * b.c0, coef };
}

export function affine(n, ctx) {
  if (rank(classOf(n, ctx)) > rank('affine')) throw new Error('affine form of a non-affine ' + n.t + ' node');
  if (classOf(n, ctx) === 'constant') return none(ctx.value(n));
  switch (n.t) {
    case 'var':
    case 'ref': {
      const d = ctx.defs.get(n.slot);
      if (d) {
        if (!ctx.forms.has(n.slot)) ctx.forms.set(n.slot, affine(d.ast, ctx));
        return ctx.forms.get(n.slot);
      }
      return { c0: 0, coef: new Map([[ctx.unkIndex.get(n.slot), 1]]) };
    }
    case 'konst':
      return none(CONST[n.key]);
    case 'neg':
      return scale(affine(n.a, ctx), -1);
    case 'pct':
      return shrink(affine(n.a, ctx), 100);
    case 'add':
      return combine(affine(n.a, ctx), affine(n.b, ctx), 1);
    case 'sub':
      return combine(affine(n.a, ctx), affine(n.b, ctx), -1);
    case 'mul': {
      if (classOf(n.a, ctx) === 'constant') return scale(affine(n.b, ctx), ctx.value(n.a));
      return scale(affine(n.a, ctx), ctx.value(n.b));
    }
    case 'div':
      return shrink(affine(n.a, ctx), ctx.value(n.b));
    case 'pow':
      return affine(n.a, ctx);
    default:
      throw new Error('affine form of a ' + n.t + ' node');
  }
}

const MAX_POWER = 512;

const scaleQ = (f, k) => ({ c0: Q.mul(f.c0, k), coef: new Map([...f.coef].map(([i, v]) => [i, Q.mul(v, k)])) });
const shrinkQ = (f, k) => ({ c0: Q.div(f.c0, k), coef: new Map([...f.coef].map(([i, v]) => [i, Q.div(v, k)])) });
const noneQ = c0 => ({ c0, coef: new Map() });

function combineQ(a, b, sign) {
  const coef = new Map(a.coef);
  for (const [i, v] of b.coef) coef.set(i, coef.has(i) ? (sign > 0 ? Q.add(coef.get(i), v) : Q.sub(coef.get(i), v)) : sign > 0 ? v : Q.neg(v));
  return { c0: sign > 0 ? Q.add(a.c0, b.c0) : Q.sub(a.c0, b.c0), coef };
}

function inexactly(n, ctx) {
  ctx.exact.inexact = true;
  return Q.fromDouble(ctx.value(n));
}

function literal(n) {
  return Q.fromDecimal(n.text ?? String(n.v));
}

function power(base, k) {
  let out = Q.from(1);
  for (let i = 0; i < Math.abs(k); i++) out = Q.mul(out, base);
  return k < 0 ? Q.div(Q.from(1), out) : out;
}

export function exactValue(n, ctx) {
  ctx.exact ??= { forms: new Map(), values: new Map(), inexact: false };
  switch (n.t) {
    case 'num':
      return literal(n);
    case 'konst':
      return inexactly(n, ctx);
    case 'var':
    case 'ref': {
      const d = ctx.defs.get(n.slot);
      if (!ctx.exact.values.has(n.slot)) ctx.exact.values.set(n.slot, exactValue(d.ast, ctx));
      return ctx.exact.values.get(n.slot);
    }
    case 'neg':
      return Q.neg(exactValue(n.a, ctx));
    case 'pct':
      return Q.div(exactValue(n.a, ctx), Q.from(100));
    case 'add':
      return Q.add(exactValue(n.a, ctx), exactValue(n.b, ctx));
    case 'sub':
      return Q.sub(exactValue(n.a, ctx), exactValue(n.b, ctx));
    case 'mul':
      return Q.mul(exactValue(n.a, ctx), exactValue(n.b, ctx));
    case 'div':
      return Q.div(exactValue(n.a, ctx), exactValue(n.b, ctx));
    case 'pow': {
      const k = exactValue(n.b, ctx);
      if (!Q.isInt(k) || Q.cmp(Q.abs(k), Q.from(MAX_POWER)) > 0) return inexactly(n, ctx);
      if (Q.isZero(k)) return Q.from(1);
      const base = exactValue(n.a, ctx);
      return power(base, Number(k.n));
    }
    default:
      return inexactly(n, ctx);
  }
}

export function affineExact(n, ctx) {
  if (rank(classOf(n, ctx)) > rank('affine')) throw new Error('affine form of a non-affine ' + n.t + ' node');
  ctx.exact ??= { forms: new Map(), values: new Map(), inexact: false };
  if (classOf(n, ctx) === 'constant') return noneQ(exactValue(n, ctx));
  switch (n.t) {
    case 'var':
    case 'ref': {
      const d = ctx.defs.get(n.slot);
      if (d) {
        if (!ctx.exact.forms.has(n.slot)) ctx.exact.forms.set(n.slot, affineExact(d.ast, ctx));
        return ctx.exact.forms.get(n.slot);
      }
      return { c0: Q.from(0), coef: new Map([[ctx.unkIndex.get(n.slot), Q.from(1)]]) };
    }
    case 'neg':
      return scaleQ(affineExact(n.a, ctx), Q.from(-1));
    case 'pct':
      return shrinkQ(affineExact(n.a, ctx), Q.from(100));
    case 'add':
      return combineQ(affineExact(n.a, ctx), affineExact(n.b, ctx), 1);
    case 'sub':
      return combineQ(affineExact(n.a, ctx), affineExact(n.b, ctx), -1);
    case 'mul': {
      if (classOf(n.a, ctx) === 'constant') return scaleQ(affineExact(n.b, ctx), exactValue(n.a, ctx));
      return scaleQ(affineExact(n.a, ctx), exactValue(n.b, ctx));
    }
    case 'div':
      return shrinkQ(affineExact(n.a, ctx), exactValue(n.b, ctx));
    case 'pow':
      return affineExact(n.a, ctx);
    default:
      throw new Error('affine form of a ' + n.t + ' node');
  }
}
