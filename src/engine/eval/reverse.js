import { holdsCode } from '../constants.js';

const VALUE = {
  sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  ln: Math.log, log: Math.log10, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign
};

const DERIVATIVE = {
  sqrt: (x, y) => 0.5 / y,
  abs: x => Math.sign(x),
  sin: x => Math.cos(x),
  cos: x => -Math.sin(x),
  tan: x => 1 / (Math.cos(x) * Math.cos(x)),
  asin: x => 1 / Math.sqrt(1 - x * x),
  acos: x => -1 / Math.sqrt(1 - x * x),
  atan: x => 1 / (1 + x * x),
  ln: x => 1 / x,
  log: x => 1 / (x * Math.LN10),
  exp: (x, y) => y,
  round: () => 0,
  floor: () => 0,
  ceil: () => 0,
  sign: () => 0
};

function forward(n, E, tape) {
  let v;
  switch (n.t) {
    case 'num': v = n.v; break;
    case 'konst': v = n.key === 'pi' ? Math.PI : Math.E; break;
    case 'var':
    case 'ref': v = E[n.slot]; break;
    case 'neg': v = -forward(n.a, E, tape); break;
    case 'pct': v = forward(n.a, E, tape) / 100; break;
    case 'add': v = forward(n.a, E, tape) + forward(n.b, E, tape); break;
    case 'sub': v = forward(n.a, E, tape) - forward(n.b, E, tape); break;
    case 'mul': v = forward(n.a, E, tape) * forward(n.b, E, tape); break;
    case 'div': v = forward(n.a, E, tape) / forward(n.b, E, tape); break;
    case 'pow': v = Math.pow(forward(n.a, E, tape), forward(n.b, E, tape)); break;
    case 'call': {
      const args = n.args.map(a => forward(a, E, tape));
      v = n.fn === 'if$' ? (holdsCode(args[0], args[1], args[2]) ? args[3] : args[4]) : n.fn === 'min' ? Math.min(...args) : n.fn === 'max' ? Math.max(...args) : VALUE[n.fn](args[0]);
      break;
    }
    default:
      throw new Error('cannot differentiate a ' + n.t + ' node');
  }
  tape.set(n, v);
  return v;
}

function varies(n, cx) {
  if (cx.memo.has(n)) return cx.memo.get(n);
  let yes;
  if (n.t === 'var' || n.t === 'ref') yes = cx.dep.has(n.slot);
  else if (n.t === 'call') yes = n.args.some(a => varies(a, cx));
  else yes = [n.a, n.b].some(c => c && varies(c, cx));
  cx.memo.set(n, yes);
  return yes;
}

function backward(n, a, cx) {
  const val = x => cx.tape.get(x), slots = cx.slots;
  switch (n.t) {
    case 'var':
    case 'ref':
      slots[n.slot] += a;
      return;
    case 'neg':
      backward(n.a, -a, cx);
      return;
    case 'pct':
      backward(n.a, a / 100, cx);
      return;
    case 'add':
      backward(n.a, a, cx);
      backward(n.b, a, cx);
      return;
    case 'sub':
      backward(n.a, a, cx);
      backward(n.b, -a, cx);
      return;
    case 'mul':
      backward(n.a, a * val(n.b), cx);
      backward(n.b, a * val(n.a), cx);
      return;
    case 'div': {
      const q = val(n);
      backward(n.a, a / val(n.b), cx);
      backward(n.b, -a * q / val(n.b), cx);
      return;
    }
    case 'pow': {
      const x = val(n.a), y = val(n.b), v = val(n);
      const constant = !varies(n.b, cx);
      if (y === 0 && constant) return;
      if (constant) {
        backward(n.a, a * y * Math.pow(x, y - 1), cx);
        return;
      }
      backward(n.a, a * v * y / x, cx);
      backward(n.b, a * v * Math.log(x), cx);
      return;
    }
    case 'call': {
      if (n.fn === 'if$') {
        backward(n.args[holdsCode(val(n.args[0]), val(n.args[1]), val(n.args[2])) ? 3 : 4], a, cx);
        return;
      }
      if (n.fn === 'min' || n.fn === 'max') {
        let best = 0;
        n.args.forEach((arg, i) => { if (n.fn === 'min' ? val(arg) < val(n.args[best]) : val(arg) > val(n.args[best])) best = i; });
        backward(n.args[best], a, cx);
        return;
      }
      backward(n.args[0], a * DERIVATIVE[n.fn](val(n.args[0]), val(n)), cx);
      return;
    }
    default:
      return;
  }
}

export function gradient(M, x, root) {
  const tape = new Map(), E = new Float64Array(M.names.length), dep = new Set(M.unk);
  M.unk.forEach((s, i) => { E[s] = x[i]; });
  const cx = { tape, slots: new Float64Array(M.names.length), dep, memo: new Map() };
  for (const d of M.defs) {
    E[d.slot] = forward(d.ast, E, tape);
    if (varies(d.ast, cx)) dep.add(d.slot);
  }
  const value = forward(root, E, tape);
  backward(root, 1, cx);
  for (let i = M.defs.length - 1; i >= 0; i--) {
    const d = M.defs[i];
    if (cx.slots[d.slot] !== 0) backward(d.ast, cx.slots[d.slot], cx);
  }
  return { v: value, g: M.unk.map(s => cx.slots[s]) };
}
