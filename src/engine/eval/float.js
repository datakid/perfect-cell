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
    case 'add':
    case 'sub': {
      const terms = [];
      let head = n;
      while (head.t === 'add' || head.t === 'sub') {
        terms.push({ node: head.b, plus: head.t === 'add' });
        head = head.a;
      }
      if (terms.length < 3) {
        const x = compileFloat(n.a), b = compileFloat(n.b);
        return n.t === 'add' ? E => x(E) + b(E) : E => x(E) - b(E);
      }
      terms.reverse();
      const first = compileFloat(head);
      const count = terms.length;
      const plus = new Uint8Array(count);
      const kind = new Uint8Array(count);
      const coef = new Float64Array(count);
      const slot = new Int32Array(count);
      const rest = new Array(count);
      for (let k = 0; k < count; k++) {
        const t = terms[k].node;
        plus[k] = terms[k].plus ? 1 : 0;
        if (t.t === 'mul' && t.a.t === 'num' && (t.b.t === 'var' || t.b.t === 'ref')) {
          kind[k] = 1;
          coef[k] = t.a.v;
          slot[k] = t.b.slot;
        } else if (t.t === 'var' || t.t === 'ref') {
          kind[k] = 2;
          slot[k] = t.slot;
        } else {
          kind[k] = 0;
          rest[k] = compileFloat(t);
        }
      }
      return E => {
        let s = first(E);
        for (let k = 0; k < count; k++) {
          const v = kind[k] === 1 ? coef[k] * E[slot[k]] : kind[k] === 2 ? E[slot[k]] : rest[k](E);
          s = plus[k] === 1 ? s + v : s - v;
        }
        return s;
      };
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
