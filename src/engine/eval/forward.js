import { holdsCode } from '../constants.js';

const zeros = n => new Float64Array(n);

const lin = (n, a, ka, b, kb) => {
  const g = zeros(n);
  for (let i = 0; i < n; i++) g[i] = ka * a.g[i] + kb * b.g[i];
  return g;
};

const scaled = (a, k) => {
  const g = zeros(a.g.length);
  for (let i = 0; i < g.length; i++) g[i] = a.g[i] * k;
  return g;
};

const constant = d => d.g.every(v => v === 0);

const slope = {
  sqrt: x => 0.5 / Math.sqrt(x),
  abs: x => Math.sign(x),
  sin: x => Math.cos(x),
  cos: x => -Math.sin(x),
  tan: x => 1 / (Math.cos(x) * Math.cos(x)),
  asin: x => 1 / Math.sqrt(1 - x * x),
  acos: x => -1 / Math.sqrt(1 - x * x),
  atan: x => 1 / (1 + x * x),
  ln: x => 1 / x,
  log: x => 1 / (x * Math.LN10),
  exp: x => Math.exp(x),
  round: () => 0,
  floor: () => 0,
  ceil: () => 0,
  sign: () => 0
};

const VALUE = {
  sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  ln: Math.log, log: Math.log10, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil, sign: Math.sign
};

export function dual(n, env, size) {
  switch (n.t) {
    case 'num':
      return { v: n.v, g: zeros(size) };
    case 'konst':
      return { v: n.key === 'pi' ? Math.PI : Math.E, g: zeros(size) };
    case 'var':
    case 'ref':
      return env[n.slot];
    case 'neg': {
      const a = dual(n.a, env, size);
      return { v: -a.v, g: scaled(a, -1) };
    }
    case 'pct': {
      const a = dual(n.a, env, size);
      return { v: a.v / 100, g: scaled(a, 0.01) };
    }
    case 'add': {
      const a = dual(n.a, env, size), b = dual(n.b, env, size);
      return { v: a.v + b.v, g: lin(size, a, 1, b, 1) };
    }
    case 'sub': {
      const a = dual(n.a, env, size), b = dual(n.b, env, size);
      return { v: a.v - b.v, g: lin(size, a, 1, b, -1) };
    }
    case 'mul': {
      const a = dual(n.a, env, size), b = dual(n.b, env, size);
      return { v: a.v * b.v, g: lin(size, a, b.v, b, a.v) };
    }
    case 'div': {
      const a = dual(n.a, env, size), b = dual(n.b, env, size), q = a.v / b.v;
      return { v: q, g: lin(size, a, 1 / b.v, b, -q / b.v) };
    }
    case 'pow': {
      const a = dual(n.a, env, size), b = dual(n.b, env, size), v = Math.pow(a.v, b.v);
      if (b.v === 0 && constant(b)) return { v, g: zeros(size) };
      if (constant(b)) return { v, g: scaled(a, b.v * Math.pow(a.v, b.v - 1)) };
      return { v, g: lin(size, a, v * b.v / a.v, b, v * Math.log(a.v)) };
    }
    case 'call': {
      const args = n.args.map(a => dual(a, env, size));
      if (n.fn === 'min' || n.fn === 'max') {
        let best = args[0];
        for (const a of args) if (n.fn === 'min' ? a.v < best.v : a.v > best.v) best = a;
        return { v: n.fn === 'min' ? Math.min(...args.map(a => a.v)) : Math.max(...args.map(a => a.v)), g: scaled(best, 1) };
      }
      if (n.fn === 'if$') {
        const pick = holdsCode(args[0].v, args[1].v, args[2].v) ? args[3] : args[4];
        return { v: pick.v, g: scaled(pick, 1) };
      }
      const a = args[0];
      return { v: VALUE[n.fn](a.v), g: scaled(a, slope[n.fn](a.v)) };
    }
    default:
      throw new Error('cannot differentiate a ' + n.t + ' node');
  }
}

export function seed(M, x) {
  const size = M.unk.length, env = new Array(M.names.length);
  for (let s = 0; s < env.length; s++) env[s] = { v: 0, g: zeros(size) };
  M.unk.forEach((s, i) => {
    env[s] = { v: x[i], g: zeros(size) };
    env[s].g[i] = 1;
  });
  for (const d of M.defs) env[d.slot] = dual(d.ast, env, size);
  return env;
}

export function jacobian(M, x) {
  const size = M.unk.length, env = seed(M, x);
  return {
    env,
    row: (la, ra, s) => {
      const a = dual(la, env, size), b = dual(ra, env, size);
      return { v: (a.v - b.v) * s, g: lin(size, a, s, b, -s) };
    },
    of: node => dual(node, env, size)
  };
}
