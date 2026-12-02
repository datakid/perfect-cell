export const DIGITS = 60;
const WORK = 84;
const ONE = 10n ** BigInt(WORK);

const abs = a => (a < 0n ? -a : a);
const mul = (a, b) => (a * b) / ONE;
const div = (a, b) => {
  if (b === 0n) throw new Error('division by zero');
  return (a * ONE) / b;
};

function isqrt(n) {
  if (n < 0n) throw new Error('sqrt of a negative number');
  if (n < 2n) return n;
  let x = 1n << BigInt((n.toString(2).length + 1) >> 1);
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

export function fromDecimal(text) {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(text.trim());
  if (!m || (m[2] === '' && (m[3] === undefined || m[3] === ''))) throw new Error('bad number ' + text);
  const frac = m[3] || '';
  let digits = BigInt((m[2] || '0') + frac);
  let shift = WORK - frac.length + (m[4] ? Number(m[4]) : 0);
  if (shift >= 0) digits *= 10n ** BigInt(shift);
  else digits /= 10n ** BigInt(-shift);
  return m[1] === '-' ? -digits : digits;
}

export function toDecimal(v, digits = DIGITS) {
  const neg = v < 0n;
  let a = abs(v);
  const cut = 10n ** BigInt(WORK - digits);
  a = (a + cut / 2n) / cut;
  const s = a.toString().padStart(digits + 1, '0');
  const out = s.slice(0, s.length - digits) + (digits ? '.' + s.slice(s.length - digits) : '');
  return (neg && a !== 0n ? '-' : '') + out;
}

export function toNumber(v) {
  return Number(toDecimal(v, 40));
}

const fromInt = n => BigInt(n) * ONE;

function expSeries(x) {
  let term = ONE, sum = ONE;
  for (let k = 1n; term !== 0n; k++) {
    term = mul(term, x) / k;
    sum += term;
  }
  return sum;
}

export function exp(x) {
  let halvings = 0;
  let r = x;
  while (abs(r) > ONE / 1000n) {
    r /= 2n;
    halvings++;
  }
  let v = expSeries(r);
  for (let i = 0; i < halvings; i++) v = mul(v, v);
  return v;
}

function floatOf(v) {
  return Number(toDecimal(v, 20));
}

export function ln(x) {
  if (x <= 0n) throw new Error('ln of a non-positive number');
  let y = fromDecimal(String(Math.log(floatOf(x))));
  for (let i = 0; i < 6; i++) {
    const e = exp(y);
    y += (2n * (x - e) * ONE) / (x + e);
  }
  return y;
}

function atanInv(n) {
  const big = BigInt(n);
  const sq = big * big;
  let term = ONE / big, sum = term;
  for (let k = 1n; term !== 0n; k++) {
    term /= sq;
    const t = term / (2n * k + 1n);
    sum += k % 2n === 1n ? -t : t;
    if (t === 0n) break;
  }
  return sum;
}

let piCache = null;
export function pi() {
  if (!piCache) piCache = 16n * atanInv(5) - 4n * atanInv(239);
  return piCache;
}

function sinSeries(x) {
  let term = x, sum = x;
  const x2 = mul(x, x);
  for (let k = 1n; term !== 0n; k++) {
    term = -mul(term, x2) / ((2n * k) * (2n * k + 1n));
    sum += term;
  }
  return sum;
}

function cosSeries(x) {
  let term = ONE, sum = ONE;
  const x2 = mul(x, x);
  for (let k = 1n; term !== 0n; k++) {
    term = -mul(term, x2) / ((2n * k - 1n) * (2n * k));
    sum += term;
  }
  return sum;
}

function reduce(x) {
  const twoPi = 2n * pi();
  let r = x % twoPi;
  if (r > pi()) r -= twoPi;
  if (r < -pi()) r += twoPi;
  return r;
}

export function sin(x) {
  return sinSeries(reduce(x));
}

export function cos(x) {
  return cosSeries(reduce(x));
}

export function tan(x) {
  return div(sin(x), cos(x));
}

function atanSeries(x) {
  let term = x, sum = x;
  const x2 = mul(x, x);
  for (let k = 1n; term !== 0n; k++) {
    term = -mul(term, x2);
    const t = term / (2n * k + 1n);
    sum += t;
    if (t === 0n) break;
  }
  return sum;
}

export function sqrt(x) {
  return isqrt(x * ONE);
}

export function atan(x) {
  if (x < 0n) return -atan(-x);
  if (x > ONE) return pi() / 2n - atan(div(ONE, x));
  let r = x;
  let doublings = 0;
  while (r > ONE / 10n) {
    r = div(r, ONE + sqrt(ONE + mul(r, r)));
    doublings++;
  }
  return atanSeries(r) << BigInt(doublings);
}

export function asin(x) {
  if (abs(x) > ONE) throw new Error('asin out of range');
  if (x === ONE) return pi() / 2n;
  if (x === -ONE) return -pi() / 2n;
  return atan(div(x, sqrt(ONE - mul(x, x))));
}

export function acos(x) {
  return pi() / 2n - asin(x);
}

export function pow(a, b) {
  if (b % ONE === 0n) {
    let n = abs(b / ONE);
    let base = a, out = ONE;
    while (n > 0n) {
      if (n & 1n) out = mul(out, base);
      base = mul(base, base);
      n >>= 1n;
    }
    return b < 0n ? div(ONE, out) : out;
  }
  if (a <= 0n) throw new Error('fractional power of a non-positive number');
  return exp(mul(b, ln(a)));
}

const FUNCS = { sqrt, exp, ln, sin, cos, tan, atan, asin, acos, abs: x => abs(x), log: x => div(ln(x), ln(fromInt(10))) };
const NAMES = { pi: () => pi(), e: () => exp(ONE) };

export function evaluate(text) {
  const tokens = [];
  const re = /\s*(?:(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_]\w*)|(.))/gy;
  let m;
  while (re.lastIndex < text.length && (m = re.exec(text))) {
    if (m[1] !== undefined) tokens.push({ t: 'n', v: m[1] });
    else if (m[2] !== undefined) tokens.push({ t: 'i', v: m[2].toLowerCase() });
    else if (m[3] !== undefined && m[3].trim() !== '') tokens.push({ t: 'o', v: m[3] });
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const take = v => {
    const t = tokens[pos];
    if (!t || (v !== undefined && t.v !== v)) throw new Error('expected ' + v + ' in ' + text);
    pos++;
    return t;
  };
  const atom = () => {
    const t = peek();
    if (!t) throw new Error('unexpected end of ' + text);
    if (t.t === 'n') { pos++; return fromDecimal(t.v); }
    if (t.t === 'i') {
      pos++;
      if (peek() && peek().v === '(') {
        take('(');
        const arg = sum();
        take(')');
        const f = FUNCS[t.v];
        if (!f) throw new Error('unknown function ' + t.v);
        return f(arg);
      }
      if (!NAMES[t.v]) throw new Error('unknown name ' + t.v);
      return NAMES[t.v]();
    }
    if (t.v === '(') { take('('); const v = sum(); take(')'); return v; }
    throw new Error('unexpected ' + t.v + ' in ' + text);
  };
  const unary = () => {
    if (peek() && peek().v === '-') { take('-'); return -unary(); }
    if (peek() && peek().v === '+') { take('+'); return unary(); }
    return power();
  };
  const power = () => {
    const base = atom();
    if (peek() && peek().v === '^') {
      take('^');
      return pow(base, unary());
    }
    return base;
  };
  const product = () => {
    let v = unary();
    while (peek() && (peek().v === '*' || peek().v === '/')) {
      const op = take().v;
      const r = unary();
      v = op === '*' ? mul(v, r) : div(v, r);
    }
    return v;
  };
  function sum() {
    let v = product();
    while (peek() && (peek().v === '+' || peek().v === '-')) {
      const op = take().v;
      const r = product();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  }
  const out = sum();
  if (pos !== tokens.length) throw new Error('trailing input in ' + text);
  return out;
}

export function value(text) {
  return toNumber(evaluate(text));
}
