import { iv, point, entire, nextUp, nextDown, PI_LO, PI_HI, ivNeg, ivAdd, ivSub, ivMul, ivDiv, ivPct, ivPow, ivPowInt, ivAbs, ivMin, ivMax, ivRound, ivFloor, ivCeil, ivSign, ivSqrt, ivExp, ivLn, ivLog10, ivSin, ivCos, ivTan, ivAsin, ivAcos, ivAtan } from '../num/interval.js';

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

export function definitionOf(model, slot) {
  if (!model.defs) return null;
  if (!Array.isArray(model.defs)) return model.defs.get(slot)?.node ?? null;
  return model.defs.find(d => d.slot === slot)?.ast ?? null;
}

const inlined = (node, index, model) => (node.t === 'var' && !index.has(node.slot) && definitionOf(model, node.slot) ? { t: 'ref', slot: node.slot } : node);

function decided(code, a, b) {
  const c = code.lo;
  if (c === 1) return a.hi < b.lo ? true : a.lo >= b.hi ? false : null;
  if (c === 2) return a.hi <= b.lo ? true : a.lo > b.hi ? false : null;
  if (c === 3) return a.lo > b.hi ? true : a.hi <= b.lo ? false : null;
  if (c === 4) return a.lo >= b.hi ? true : a.hi < b.lo ? false : null;
  if (a.lo === a.hi && b.lo === b.hi) return a.lo === b.lo;
  return a.hi < b.lo || a.lo > b.hi ? false : null;
}

export function compileInterval(node, model) {
  const index = unknownIndex(model);
  const done = new Map();
  const building = new Set();

  const definition = slot => {
    if (done.has(slot)) return done.get(slot);
    if (building.has(slot)) throw new Error('Cyclic definition');
    const def = definitionOf(model, slot);
    if (!def) throw new Error('Unknown definition slot ' + slot);
    building.add(slot);
    const fn = build(def);
    building.delete(slot);
    done.set(slot, fn);
    return fn;
  };

  const build = raw => {
    const n = inlined(raw, index, model);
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
        if (n.fn === 'if$') {
          return (box, c) => {
            const t = args.map(f => f(box, c));
            const sure = decided(t[0], t[1], t[2]);
            return sure === true ? t[3] : sure === false ? t[4] : iv(ivMin(t[3], t[4]).lo, ivMax(t[3], t[4]).hi);
          };
        }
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
  const index = unknownIndex(model);
  const walk = raw => {
    const n = inlined(raw, index, model);
    switch (n.t) {
      case 'ref': {
        if (seen.has(n.slot)) return;
        seen.add(n.slot);
        const def = definitionOf(model, n.slot);
        if (def) walk(def);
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

const LN10 = iv(nextDown(Math.LN10), nextUp(Math.LN10));
const ONE = point(1);
const ZERO = point(0);
const NONSMOOTH = new Set(['abs', 'min', 'max', 'round', 'floor', 'ceil', 'sign']);

const DERIVATIVE = {
  sqrt: u => ivDiv(ONE, ivMul(point(2), ivSqrt(u))),
  sin: u => ivCos(u),
  cos: u => ivNeg(ivSin(u)),
  tan: u => ivAdd(ONE, ivPowInt(ivTan(u), 2)),
  asin: u => ivDiv(ONE, ivSqrt(ivSub(ONE, ivPowInt(u, 2)))),
  acos: u => ivNeg(ivDiv(ONE, ivSqrt(ivSub(ONE, ivPowInt(u, 2))))),
  atan: u => ivDiv(ONE, ivAdd(ONE, ivPowInt(u, 2))),
  ln: u => ivDiv(ONE, u),
  log: u => ivDiv(ONE, ivMul(u, LN10)),
  exp: u => ivExp(u)
};

const isZero = x => x.lo === 0 && x.hi === 0 && !x.d;
const finiteIv = x => x && !x.d && Number.isFinite(x.lo) && Number.isFinite(x.hi);
const gMul = (s, x) => (isZero(x) ? ZERO : ivMul(s, x));
const gAdd = (x, y) => (isZero(x) ? y : isZero(y) ? x : ivAdd(x, y));
const gSub = (x, y) => (isZero(y) ? x : isZero(x) ? ivNeg(y) : ivSub(x, y));

export function compileIntervalSystem(nodes, model) {
  const n = model.unk.length;
  const index = unknownIndex(model);
  const zeros = Array.from({ length: n }, () => ZERO);
  const constant = v => ({ v, g: zeros, c: true });
  const done = new Map();
  const building = new Set();
  let cost = 0;

  const definition = slot => {
    if (done.has(slot)) return done.get(slot);
    if (building.has(slot)) throw new Error('Cyclic definition');
    const def = definitionOf(model, slot);
    if (!def) throw new Error('Unknown definition slot ' + slot);
    building.add(slot);
    const fn = build(def);
    building.delete(slot);
    done.set(slot, fn);
    return fn;
  };

  const mulD = (a, b) => {
    const v = ivMul(a.v, b.v);
    if (a.c && b.c) return constant(v);
    if (a.c) return { v, g: b.g.map(x => gMul(a.v, x)), c: false };
    if (b.c) return { v, g: a.g.map(x => gMul(b.v, x)), c: false };
    return { v, g: a.g.map((x, j) => gAdd(gMul(b.v, x), gMul(a.v, b.g[j]))), c: false };
  };

  const divD = (a, b) => {
    const v = ivDiv(a.v, b.v);
    if (a.c && b.c) return constant(v);
    if (b.c) return { v, g: a.g.map(x => (isZero(x) ? ZERO : ivDiv(x, b.v))), c: false };
    const sq = ivPowInt(b.v, 2);
    return { v, g: a.g.map((x, j) => ivDiv(gSub(gMul(b.v, x), gMul(a.v, b.g[j])), sq)), c: false };
  };

  const powD = (a, b) => {
    if (a.c && b.c) return constant(ivPow(a.v, b.v));
    if (b.c) {
      const p = b.v;
      if (p.lo === p.hi && Number.isInteger(p.lo) && Math.abs(p.lo) <= 1024) {
        const k = p.lo;
        const v = ivPowInt(a.v, k);
        if (k === 0) return constant(v);
        const factor = ivMul(point(k), ivPowInt(a.v, k - 1));
        return { v, g: a.g.map(x => gMul(factor, x)), c: false };
      }
      const v = ivPow(a.v, p);
      const factor = ivMul(p, ivPow(a.v, ivSub(p, ONE)));
      return { v, g: a.g.map(x => gMul(factor, x)), c: false };
    }
    const v = ivPow(a.v, b.v);
    const logA = ivLn(a.v);
    return { v, g: a.g.map((x, j) => ivMul(v, gAdd(gMul(logA, b.g[j]), isZero(x) ? ZERO : ivMul(b.v, ivDiv(x, a.v))))), c: false };
  };

  const callD = (fn, args) => {
    if (fn === 'min' || fn === 'max') {
      const fold = fn === 'min' ? ivMin : ivMax;
      const v = args.slice(1).reduce((acc, a) => fold(acc, a.v), args[0].v);
      if (args.every(a => a.c)) return constant(v);
      return { v, g: zeros.map(() => entire(true)), c: false };
    }
    const f = UNARY[fn];
    const a = args[0];
    const v = f(a.v);
    if (a.c) return constant(v);
    if (NONSMOOTH.has(fn)) return { v, g: zeros.map(() => entire(true)), c: false };
    const factor = DERIVATIVE[fn](a.v);
    return { v, g: a.g.map(x => gMul(factor, x)), c: false };
  };

  const build = raw => {
    const node = inlined(raw, index, model);
    cost++;
    switch (node.t) {
      case 'num': {
        const r = constant(literal(node.v));
        return () => r;
      }
      case 'konst': {
        const r = constant(constantEnclosure(node.key));
        return () => r;
      }
      case 'var': {
        if (!index.has(node.slot)) throw new Error('Slot ' + node.slot + ' is not an unknown');
        const i = index.get(node.slot);
        return box => ({ v: box[i], g: zeros.map((z, j) => (j === i ? ONE : z)), c: false });
      }
      case 'ref': {
        const slot = node.slot;
        const fn = definition(slot);
        return (box, cache) => {
          if (!cache.has(slot)) cache.set(slot, fn(box, cache));
          return cache.get(slot);
        };
      }
      case 'neg': {
        const a = build(node.a);
        return (box, c) => {
          const x = a(box, c);
          return { v: ivNeg(x.v), g: x.c ? zeros : x.g.map(g => (isZero(g) ? ZERO : ivNeg(g))), c: x.c };
        };
      }
      case 'pct': {
        const a = build(node.a);
        return (box, c) => {
          const x = a(box, c);
          return { v: ivPct(x.v), g: x.c ? zeros : x.g.map(g => (isZero(g) ? ZERO : ivPct(g))), c: x.c };
        };
      }
      case 'add':
      case 'sub': {
        const a = build(node.a), b = build(node.b);
        const sub = node.t === 'sub';
        return (box, c) => {
          const x = a(box, c), y = b(box, c);
          const v = sub ? ivSub(x.v, y.v) : ivAdd(x.v, y.v);
          if (x.c && y.c) return constant(v);
          return { v, g: x.g.map((g, j) => (sub ? gSub(g, y.g[j]) : gAdd(g, y.g[j]))), c: false };
        };
      }
      case 'mul':
      case 'div':
      case 'pow': {
        const a = build(node.a), b = build(node.b);
        const op = { mul: mulD, div: divD, pow: powD }[node.t];
        return (box, c) => op(a(box, c), b(box, c));
      }
      case 'call': {
        const args = node.args.map(build);
        if (!args.length) throw new Error('Function ' + node.fn + ' needs an argument');
        if (node.fn !== 'min' && node.fn !== 'max' && !(node.fn in UNARY)) throw new Error('Unknown function ' + node.fn);
        return (box, c) => callD(node.fn, args.map(a => a(box, c)));
      }
      case 'name':
        throw new Error('Unresolved name ' + node.raw);
      default:
        throw new Error('Unsupported node ' + node.t);
    }
  };

  const rows = nodes.map(build);
  return {
    cost,
    values(box) {
      if (box.length !== n || !box.every(finiteIv)) return null;
      const cache = new Map();
      const out = rows.map(r => r(box, cache).v);
      return out.every(finiteIv) ? out : null;
    },
    evaluate(box) {
      if (box.length !== n || !box.every(finiteIv)) return null;
      const cache = new Map();
      const out = rows.map(r => r(box, cache));
      if (!out.every(r => finiteIv(r.v) && r.g.every(finiteIv))) return null;
      return { values: out.map(r => r.v), jacobian: out.map(r => r.g) };
    }
  };
}
