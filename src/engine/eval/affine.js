import { CONST } from '../constants.js';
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
