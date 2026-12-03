import { iv, point, entire, nextUp, nextDown, PI_LO, PI_HI, ivNeg, ivAdd, ivSub, ivMul, ivDiv, ivPct, ivPow, ivAbs, ivMin, ivMax, ivRound, ivFloor, ivCeil, ivSign, ivSqrt, ivExp, ivLn, ivLog10, ivSin, ivCos, ivTan, ivAsin, ivAcos, ivAtan } from '../num/interval.js';

const UNARY = {
  sqrt: ivSqrt, abs: ivAbs, sin: ivSin, cos: ivCos, tan: ivTan, asin: ivAsin, acos: ivAcos, atan: ivAtan,
  ln: ivLn, log: ivLog10, exp: ivExp, round: ivRound, floor: ivFloor, ceil: ivCeil, sign: ivSign
};

const ASSUMED = new Set(['sqrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'ln', 'log', 'exp']);

export function literal(v) {
  if (!Number.isFinite(v)) return entire(true);
  return Number.isInteger(v) && Math.abs(v) <= 9007199254740992 ? point(v) : iv(nextDown(v), nextUp(v));
}

function constantEnclosure(key) {
  if (key === 'pi') return iv(PI_LO, PI_HI);
  if (key === 'e') return iv(Math.E, nextUp(Math.E));
  throw new Error('Unknown constant ' + key);
}

function unknownIndex(model) {
  return new Map(model.unk.map((slot, i) => [slot, i]));
}

export function compileInterval(node, model) {
  const index = unknownIndex(model);
  const done = new Map();
  const building = new Set();

  const definition = slot => {
    if (done.has(slot)) return done.get(slot);
    if (building.has(slot)) throw new Error('Cyclic definition');
    const def = model.defs.get(slot);
    if (!def) throw new Error('Unknown definition slot ' + slot);
    building.add(slot);
    const fn = build(def.node);
    building.delete(slot);
    done.set(slot, fn);
    return fn;
  };

  const build = n => {
    switch (n.t) {
      case 'num': {
        const r = literal(n.v);
        return () => r;
      }
      case 'konst': {
        const r = constantEnclosure(n.key);
        return () => r;
      }
      case 'var': {
        if (!index.has(n.slot)) throw new Error('Slot ' + n.slot + ' is not an unknown');
        const i = index.get(n.slot);
        return box => box[i];
      }
      case 'ref': {
        const slot = n.slot;
        const fn = definition(slot);
        return (box, cache) => {
          if (cache.has(slot)) return cache.get(slot);
          const r = fn(box, cache);
          cache.set(slot, r);
          return r;
        };
      }
      case 'neg': {
        const a = build(n.a);
        return (box, c) => ivNeg(a(box, c));
      }
      case 'pct': {
        const a = build(n.a);
        return (box, c) => ivPct(a(box, c));
      }
      case 'add':
      case 'sub':
      case 'mul':
      case 'div':
      case 'pow': {
        const op = { add: ivAdd, sub: ivSub, mul: ivMul, div: ivDiv, pow: ivPow }[n.t];
        const a = build(n.a), b = build(n.b);
        return (box, c) => op(a(box, c), b(box, c));
      }
      case 'call': {
        const args = n.args.map(build);
        if (!args.length) throw new Error('Function ' + n.fn + ' needs an argument');
        if (n.fn === 'min' || n.fn === 'max') {
          const fold = n.fn === 'min' ? ivMin : ivMax;
          return (box, c) => args.slice(1).reduce((acc, f) => fold(acc, f(box, c)), args[0](box, c));
        }
        if (!(n.fn in UNARY)) throw new Error('Unknown function ' + n.fn);
        const f = UNARY[n.fn];
        return (box, c) => f(args[0](box, c));
      }
      case 'name':
        throw new Error('Unresolved name ' + n.raw);
      default:
        throw new Error('Unsupported node ' + n.t);
    }
  };

  const fn = build(node);
  return box => fn(box, new Map());
}

export function assumedFunctions(node, model) {
  const seen = new Set();
  const used = new Set();
  const walk = n => {
    switch (n.t) {
      case 'ref': {
        if (seen.has(n.slot)) return;
        seen.add(n.slot);
        const def = model.defs.get(n.slot);
        if (def) walk(def.node);
        return;
      }
      case 'neg':
      case 'pct':
        walk(n.a);
        return;
      case 'add':
      case 'sub':
      case 'mul':
      case 'div':
        walk(n.a);
        walk(n.b);
        return;
      case 'pow': {
        walk(n.a);
        walk(n.b);
        const exact = n.b.t === 'num' && Number.isInteger(n.b.v) && Math.abs(n.b.v) <= 2;
        const negated = n.b.t === 'neg' && n.b.a.t === 'num' && Number.isInteger(n.b.a.v) && Math.abs(n.b.a.v) <= 2;
        if (!exact && !negated) used.add('pow');
        return;
      }
      case 'call':
        if (ASSUMED.has(n.fn)) used.add(n.fn);
        n.args.forEach(walk);
        return;
      default:
    }
  };
  walk(node);
  return [...used].sort();
}
