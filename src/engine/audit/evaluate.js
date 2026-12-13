const holdsCode = (code, a, b) => (code === 0 ? a === b : code === 1 ? a < b : code === 2 ? a <= b : code === 3 ? a > b : a >= b);

const FUNCTIONS = {
  sqrt: x => Math.sqrt(x),
  abs: x => Math.abs(x),
  sin: x => Math.sin(x),
  cos: x => Math.cos(x),
  tan: x => Math.tan(x),
  asin: x => Math.asin(x),
  acos: x => Math.acos(x),
  atan: x => Math.atan(x),
  ln: x => Math.log(x),
  log: x => Math.log10(x),
  exp: x => Math.exp(x),
  round: x => Math.round(x),
  floor: x => Math.floor(x),
  ceil: x => Math.ceil(x),
  sign: x => Math.sign(x)
};

const CONSTANTS = { pi: Math.PI, e: Math.E };

export function evaluate(n, E) {
  switch (n.t) {
    case 'num':
      return n.v;
    case 'konst':
      return CONSTANTS[n.key];
    case 'var':
    case 'ref':
      return E[n.slot];
    case 'neg':
      return -evaluate(n.a, E);
    case 'pct':
      return evaluate(n.a, E) / 100;
    case 'pow':
      return Math.pow(evaluate(n.a, E), evaluate(n.b, E));
    case 'mul':
      return evaluate(n.a, E) * evaluate(n.b, E);
    case 'div':
      return evaluate(n.a, E) / evaluate(n.b, E);
    case 'add':
      return evaluate(n.a, E) + evaluate(n.b, E);
    case 'sub':
      return evaluate(n.a, E) - evaluate(n.b, E);
    case 'call': {
      const values = n.args.map(a => evaluate(a, E));
      if (n.fn === 'if$') return holdsCode(values[0], values[1], values[2]) ? values[3] : values[4];
      if (n.fn === 'min') return Math.min(...values);
      if (n.fn === 'max') return Math.max(...values);
      return FUNCTIONS[n.fn](values[0]);
    }
    default:
      throw new Error('audit cannot evaluate a ' + n.t + ' node');
  }
}

export function environment(M, x) {
  const E = new Float64Array(M.names.length);
  for (let i = 0; i < M.unk.length; i++) E[M.unk[i]] = x[i];
  for (const d of M.defs) E[d.slot] = evaluate(d.ast, E);
  return E;
}
