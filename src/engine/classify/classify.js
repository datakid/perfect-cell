export const CLASSES = ['constant', 'affine', 'quadratic', 'polynomial', 'smooth', 'nonsmooth'];

const SMOOTH = new Set(['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp']);
const NONSMOOTH = new Set(['abs', 'min', 'max', 'round', 'floor', 'ceil', 'sign', 'if$']);

export const rank = c => CLASSES.indexOf(c);

export const worst = (...cs) => cs.reduce((a, b) => (rank(b) > rank(a) ? b : a), 'constant');

export function classOf(n, ctx) {
  const seen = ctx.nodeClass ??= new WeakMap();
  let c = seen.get(n);
  if (c === undefined) {
    c = classOfNode(n, ctx);
    seen.set(n, c);
  }
  return c;
}

function classOfNode(n, ctx) {
  switch (n.t) {
    case 'num':
    case 'konst':
      return 'constant';
    case 'var':
    case 'ref': {
      const d = ctx.defs.get(n.slot);
      if (!d) return 'affine';
      if (!ctx.memo.has(n.slot)) ctx.memo.set(n.slot, classOf(d.ast, ctx));
      return ctx.memo.get(n.slot);
    }
    case 'neg':
    case 'pct':
      return classOf(n.a, ctx);
    case 'add':
    case 'sub':
      return worst(classOf(n.a, ctx), classOf(n.b, ctx));
    case 'mul': {
      const a = classOf(n.a, ctx), b = classOf(n.b, ctx);
      if (a === 'constant') return b;
      if (b === 'constant') return a;
      if (rank(a) > rank('polynomial') || rank(b) > rank('polynomial')) return worst(a, b, 'smooth');
      if (a === 'affine' && b === 'affine') return 'quadratic';
      return 'polynomial';
    }
    case 'div': {
      const a = classOf(n.a, ctx), b = classOf(n.b, ctx);
      if (b === 'constant') {
        if (a === 'constant') return 'constant';
        const d = ctx.value(n.b);
        return d !== 0 && Number.isFinite(d) ? a : worst(a, 'smooth');
      }
      return worst(a, b, 'smooth');
    }
    case 'pow': {
      const a = classOf(n.a, ctx), b = classOf(n.b, ctx);
      if (a === 'constant' && b === 'constant') return 'constant';
      if (b !== 'constant') return worst(a, b, 'smooth');
      const k = ctx.value(n.b);
      if (!Number.isInteger(k) || k < 0) return worst(a, 'smooth');
      if (k === 0) return 'constant';
      if (k === 1) return a;
      if (a === 'affine' && k === 2) return 'quadratic';
      return rank(a) <= rank('polynomial') ? 'polynomial' : worst(a, 'smooth');
    }
    case 'call': {
      const cs = n.args.map(a => classOf(a, ctx));
      if (cs.every(c => c === 'constant')) return 'constant';
      if (NONSMOOTH.has(n.fn)) return 'nonsmooth';
      if (SMOOTH.has(n.fn)) return worst('smooth', ...cs);
      return 'nonsmooth';
    }
    default:
      throw new Error('cannot classify a ' + n.t + ' node');
  }
}
