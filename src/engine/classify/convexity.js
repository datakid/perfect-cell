import { compileInterval, definitionOf } from '../eval/interval.js';

const flip = c => (c === 'convex' ? 'concave' : c === 'concave' ? 'convex' : c);
const signOf = r => (r.d ? 'any' : r.lo >= 0 ? 'pos' : r.hi <= 0 ? 'neg' : 'any');

export function analyse(node, model, box, wider = false) {
  const memo = new Map();
  const constant = new Map();

  const named = n => (n.t === 'var' && !model.unk.includes(n.slot) && definitionOf(model, n.slot) ? { t: 'ref', slot: n.slot } : n);

  const isConstant = raw => {
    const n = named(raw);
    switch (n.t) {
      case 'num':
      case 'konst':
        return true;
      case 'var':
        return false;
      case 'ref': {
        if (!constant.has(n.slot)) constant.set(n.slot, isConstant(definitionOf(model, n.slot)));
        return constant.get(n.slot);
      }
      case 'neg':
      case 'pct':
        return isConstant(n.a);
      case 'call':
        return n.args.every(isConstant);
      default:
        return isConstant(n.a) && isConstant(n.b);
    }
  };

  const range = n => compileInterval(n, model)(box);

  const scale = (c, x) => {
    if (x === 'affine') return 'affine';
    const r = range(c);
    if (r.d) return 'unknown';
    if (r.lo === 0 && r.hi === 0) return 'affine';
    if (r.lo >= 0) return x;
    if (r.hi <= 0) return flip(x);
    return 'unknown';
  };

  const sum = (a, b) => {
    if (a === 'unknown' || b === 'unknown') return 'unknown';
    if (a === 'affine') return b;
    if (b === 'affine') return a;
    return a === b ? a : 'unknown';
  };

  const visit = raw => {
    const n = named(raw);
    if (n.t === 'ref') {
      if (!memo.has(n.slot)) memo.set(n.slot, visit(definitionOf(model, n.slot)));
      return memo.get(n.slot);
    }
    if (isConstant(n)) return 'affine';
    switch (n.t) {
      case 'var':
        return 'affine';
      case 'neg':
        return flip(visit(n.a));
      case 'pct':
        return visit(n.a);
      case 'add':
        return sum(visit(n.a), visit(n.b));
      case 'sub':
        return sum(visit(n.a), flip(visit(n.b)));
      case 'mul':
        if (isConstant(n.a)) return scale(n.a, visit(n.b));
        if (isConstant(n.b)) return scale(n.b, visit(n.a));
        return 'unknown';
      case 'div': {
        if (!isConstant(n.b)) return wider ? reciprocal(n) : 'unknown';
        const d = range(n.b);
        if (d.lo <= 0 && d.hi >= 0) return 'unknown';
        return scale(n.b, visit(n.a));
      }
      case 'pow':
        return power(n);
      case 'call':
        return n.fn === 'if$' ? 'unknown' : call(n);
      default:
        return 'unknown';
    }
  };

  const overAffine = (c, base, curv) => {
    if (curv !== 'affine' || !isConstant(c)) return 'unknown';
    const b = range(base);
    const k = range(c);
    if (b.d || k.d || !(b.lo > 0)) return 'unknown';
    return k.lo >= 0 ? 'convex' : k.hi <= 0 ? 'concave' : 'unknown';
  };

  const reciprocal = n => (isConstant(n.a) ? overAffine(n.a, n.b, visit(n.b)) : 'unknown');

  const squares = raw => {
    const n = named(raw);
    if (isConstant(n)) {
      const r = range(n);
      return !r.d && r.lo >= 0;
    }
    if (n.t === 'ref') return squares(definitionOf(model, n.slot));
    if (n.t === 'add') return squares(n.a) && squares(n.b);
    if (n.t === 'mul') return (isConstant(n.a) && squares(n.a) && squares(n.b)) || (isConstant(n.b) && squares(n.b) && squares(n.a));
    if (n.t !== 'pow' || !isConstant(n.b) || visit(n.a) !== 'affine') return false;
    const p = range(n.b);
    return !p.d && p.lo === 2 && p.hi === 2;
  };

  const power = n => {
    if (!isConstant(n.b)) return 'unknown';
    const kind = visit(n.a);
    const p = range(n.b);
    if (p.d || p.hi - p.lo >= 1e-12) return 'unknown';
    const whole = Number.isInteger(p.lo) && p.lo === p.hi;
    if (whole && p.lo === 0) return 'affine';
    if (whole && p.lo === 1) return kind;
    if (kind !== 'affine') return 'unknown';
    if (whole && p.lo >= 2 && p.lo % 2 === 0) return 'convex';
    const base = range(n.a);
    if (wider && p.hi < 0) return !base.d && base.lo > 0 ? 'convex' : 'unknown';
    const nonneg = !base.d && base.lo >= 0;
    if (p.lo >= 1 && nonneg) return 'convex';
    if (p.lo > 0 && p.hi < 1 && nonneg) return 'concave';
    return 'unknown';
  };

  const call = n => {
    const kinds = n.args.map(visit);
    const arg = n.args[0];
    switch (n.fn) {
      case 'exp':
        return kinds[0] === 'affine' ? 'convex' : 'unknown';
      case 'ln': {
        const r = range(arg);
        return kinds[0] === 'affine' && !r.d && r.lo > 0 ? 'concave' : 'unknown';
      }
      case 'sqrt': {
        if (wider && kinds[0] !== 'affine' && squares(arg)) return 'convex';
        const r = range(arg);
        return kinds[0] === 'affine' && !r.d && r.lo >= 0 ? 'concave' : 'unknown';
      }
      case 'abs':
        return kinds[0] === 'affine' ? 'convex' : 'unknown';
      case 'max':
        return kinds.every(k => k === 'convex' || k === 'affine') ? 'convex' : 'unknown';
      case 'min':
        return kinds.every(k => k === 'concave' || k === 'affine') ? 'concave' : 'unknown';
      default:
        return 'unknown';
    }
  };

  const curv = visit(node);
  return { curv, sign: signOf(range(node)) };
}

export function convexSheet(model, box) {
  const reasons = [];
  if (model.ints.length) reasons.push('whole numbers');
  if (model.obj) {
    const want = model.obj.sign === 1 ? 'convex' : 'concave';
    const got = analyse(model.obj.node, model, box, true).curv;
    if (got !== want && got !== 'affine') reasons.push('goal is not ' + want);
  }
  model.cons.forEach((con, i) => {
    const l = analyse(con.l, model, box, true).curv, r = analyse(con.r, model, box, true).curv;
    const fine = (a, b) => (a === 'convex' || a === 'affine') && (b === 'concave' || b === 'affine');
    const ok = con.op === '=' ? l === 'affine' && r === 'affine' : con.op === '<' ? fine(l, r) : fine(r, l);
    if (!ok) reasons.push('rule ' + (i + 1) + ' is not convex');
  });
  return { convex: reasons.length === 0, reasons };
}
