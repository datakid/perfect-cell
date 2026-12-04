import { CONST, FN } from '../constants.js';

export function compileFloat(n) {
  switch (n.t) {
    case 'num': {
      const v = n.v;
      return () => v;
    }
    case 'var':
    case 'ref': {
      const i = n.slot;
      return E => E[i];
    }
    case 'konst': {
      const v = CONST[n.key];
      return () => v;
    }
    case 'neg': {
      const a = compileFloat(n.a);
      return E => -a(E);
    }
    case 'pct': {
      const x = compileFloat(n.a);
      return E => x(E) / 100;
    }
    case 'pow': {
      const a = compileFloat(n.a), b = compileFloat(n.b);
      return E => Math.pow(a(E), b(E));
    }
    case 'mul': {
      const x = compileFloat(n.a), b = compileFloat(n.b);
      return E => x(E) * b(E);
    }
    case 'div': {
      const x = compileFloat(n.a), b = compileFloat(n.b);
      return E => x(E) / b(E);
    }
    case 'add': {
      const x = compileFloat(n.a), b = compileFloat(n.b);
      return E => x(E) + b(E);
    }
    case 'sub': {
      const x = compileFloat(n.a), b = compileFloat(n.b);
      return E => x(E) - b(E);
    }
    case 'call': {
      const f = FN[n.fn];
      const a = n.args.map(compileFloat);
      if (a.length === 1) {
        const a0 = a[0];
        return E => f(a0(E));
      }
      return E => f(...a.map(g => g(E)));
    }
    default:
      throw new Error('cannot evaluate a ' + n.t + ' node');
  }
}
