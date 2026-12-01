const f64 = new Float64Array(1);
const i64 = new BigInt64Array(f64.buffer);

export const ELEM_ULPS = 3;
export const TRIG_LIMIT = 1e5;
const PHASE_EPS = 1e-9;
const TWO_PI = 2 * Math.PI;

export function nextUp(x) {
  if (x !== x || x === Infinity) return x;
  if (x === 0) return 5e-324;
  f64[0] = x;
  i64[0] += x > 0 ? 1n : -1n;
  return f64[0];
}

export function nextDown(x) {
  if (x !== x || x === -Infinity) return x;
  if (x === 0) return -5e-324;
  f64[0] = x;
  i64[0] += x > 0 ? -1n : 1n;
  return f64[0];
}

export const PI_LO = Math.PI;
export const PI_HI = nextUp(Math.PI);

const clean = x => (x === 0 ? 0 : x);

export function iv(lo, hi, d = false) {
  if (!(lo <= hi)) throw new RangeError('interval bounds out of order');
  return { lo: clean(lo), hi: clean(hi), d };
}

export function point(x) {
  return iv(x, x);
}

export function entire(d = false) {
  return { lo: -Infinity, hi: Infinity, d };
}

function down(x, k) {
  for (let i = 0; i < k; i++) x = nextDown(x);
  return x;
}

function up(x, k) {
  for (let i = 0; i < k; i++) x = nextUp(x);
  return x;
}

function widen(lo, hi, k, d) {
  return iv(down(lo !== lo ? -Infinity : lo, k), up(hi !== hi ? Infinity : hi, k), d);
}

function elem(lo, hi, d) {
  return widen(lo, hi, ELEM_ULPS, d);
}

function spread(values) {
  let lo = Infinity, hi = -Infinity;
  for (const v of values) {
    if (v !== v) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo <= hi ? [lo, hi] : [-Infinity, Infinity];
}

function withDoubt(r, d) {
  return d && !r.d ? { lo: r.lo, hi: r.hi, d: true } : r;
}

export function width(a) {
  return a.hi - a.lo;
}

export function mid(a) {
  if (a.lo === -Infinity && a.hi === Infinity) return 0;
  if (a.lo === -Infinity) return a.hi;
  if (a.hi === Infinity) return a.lo;
  return a.lo / 2 + a.hi / 2;
}

export function contains(a, x) {
  return a.lo <= x && x <= a.hi;
}

export function containsZero(a) {
  return a.lo <= 0 && a.hi >= 0;
}

export function hull(a, b) {
  return iv(Math.min(a.lo, b.lo), Math.max(a.hi, b.hi), a.d || b.d);
}

export function intersect(a, b) {
  const lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi);
  return lo <= hi ? iv(lo, hi, a.d || b.d) : null;
}

export function interior(a, b) {
  return b.lo < a.lo && a.hi < b.hi;
}

export function bisect(a) {
  const m = mid(a);
  return [iv(a.lo, m, a.d), iv(m, a.hi, a.d)];
}

export function ivNeg(a) {
  return iv(-a.hi, -a.lo, a.d);
}

export function ivAdd(a, b) {
  return widen(a.lo + b.lo, a.hi + b.hi, 1, a.d || b.d);
}

export function ivSub(a, b) {
  return widen(a.lo - b.hi, a.hi - b.lo, 1, a.d || b.d);
}

const prod = (x, y) => {
  const p = x * y;
  return p !== p ? 0 : p;
};

export function ivMul(a, b) {
  const [lo, hi] = spread([prod(a.lo, b.lo), prod(a.lo, b.hi), prod(a.hi, b.lo), prod(a.hi, b.hi)]);
  return widen(lo, hi, 1, a.d || b.d);
}

export function ivDiv(a, b) {
  const d = a.d || b.d;
  if (containsZero(b)) return entire(d);
  const [lo, hi] = spread([a.lo / b.lo, a.lo / b.hi, a.hi / b.lo, a.hi / b.hi]);
  return widen(lo, hi, 1, d);
}

export function ivPct(a) {
  return ivDiv(a, point(100));
}

export function ivAbs(a) {
  if (a.lo >= 0) return iv(a.lo, a.hi, a.d);
  if (a.hi <= 0) return iv(-a.hi, -a.lo, a.d);
  return iv(0, Math.max(-a.lo, a.hi), a.d);
}

export function ivMin(a, b) {
  return iv(Math.min(a.lo, b.lo), Math.min(a.hi, b.hi), a.d || b.d);
}

export function ivMax(a, b) {
  return iv(Math.max(a.lo, b.lo), Math.max(a.hi, b.hi), a.d || b.d);
}

export function ivRound(a) {
  return iv(Math.round(a.lo), Math.round(a.hi), a.d);
}

export function ivFloor(a) {
  return iv(Math.floor(a.lo), Math.floor(a.hi), a.d);
}

export function ivCeil(a) {
  return iv(Math.ceil(a.lo), Math.ceil(a.hi), a.d);
}

export function ivSign(a) {
  return iv(Math.sign(a.lo), Math.sign(a.hi), a.d);
}

export function ivSqrt(a) {
  if (a.hi < 0) return entire(true);
  const lo = a.lo <= 0 ? 0 : Math.max(0, down(Math.sqrt(a.lo), ELEM_ULPS));
  return iv(lo, up(Math.sqrt(a.hi), ELEM_ULPS), a.d || a.lo < 0);
}

export function ivExp(a) {
  return iv(Math.max(0, down(Math.exp(a.lo), ELEM_ULPS)), up(Math.exp(a.hi), ELEM_ULPS), a.d);
}

function logOf(a, f) {
  if (a.hi <= 0) return entire(true);
  const lo = a.lo <= 0 ? -Infinity : down(f(a.lo), ELEM_ULPS);
  return iv(lo, up(f(a.hi), ELEM_ULPS), a.d || a.lo <= 0);
}

export function ivLn(a) {
  return logOf(a, Math.log);
}

export function ivLog10(a) {
  return logOf(a, Math.log10);
}

export function ivAsin(a) {
  if (a.lo > 1 || a.hi < -1) return entire(true);
  const lo = Math.max(a.lo, -1), hi = Math.min(a.hi, 1);
  return elem(Math.asin(lo), Math.asin(hi), a.d || a.lo < -1 || a.hi > 1);
}

export function ivAcos(a) {
  if (a.lo > 1 || a.hi < -1) return entire(true);
  const lo = Math.max(a.lo, -1), hi = Math.min(a.hi, 1);
  return elem(Math.acos(hi), Math.acos(lo), a.d || a.lo < -1 || a.hi > 1);
}

export function ivAtan(a) {
  return elem(Math.atan(a.lo), Math.atan(a.hi), a.d);
}

function hasPhase(lo, hi, phase) {
  const k = Math.ceil((lo - PHASE_EPS - phase) / TWO_PI);
  return phase + k * TWO_PI <= hi + PHASE_EPS;
}

function trig(a, f, maxPhase, minPhase) {
  if (!(Math.abs(a.lo) <= TRIG_LIMIT && Math.abs(a.hi) <= TRIG_LIMIT) || a.hi - a.lo >= TWO_PI) return iv(-1, 1, a.d);
  const x = f(a.lo), y = f(a.hi);
  const lo = hasPhase(a.lo, a.hi, minPhase) ? -1 : Math.max(-1, down(Math.min(x, y), ELEM_ULPS));
  const hi = hasPhase(a.lo, a.hi, maxPhase) ? 1 : Math.min(1, up(Math.max(x, y), ELEM_ULPS));
  return iv(lo, hi, a.d);
}

export function ivSin(a) {
  return trig(a, Math.sin, Math.PI / 2, -Math.PI / 2);
}

export function ivCos(a) {
  return trig(a, Math.cos, 0, Math.PI);
}

export function ivTan(a) {
  if (!(Math.abs(a.lo) <= TRIG_LIMIT && Math.abs(a.hi) <= TRIG_LIMIT) || a.hi - a.lo >= Math.PI) return entire(a.d);
  const k = Math.ceil((a.lo - PHASE_EPS - Math.PI / 2) / Math.PI);
  if (Math.PI / 2 + k * Math.PI <= a.hi + PHASE_EPS) return entire(a.d);
  return elem(Math.tan(a.lo), Math.tan(a.hi), a.d);
}

export function ivPowInt(a, n) {
  if (n === 0) return iv(1, 1, a.d);
  if (n === 1) return a;
  if (n < 0) return ivDiv(point(1), ivPowInt(a, -n));
  const square = n === 2;
  const k = square ? 1 : ELEM_ULPS;
  const f = square ? x => x * x : x => Math.pow(x, n);
  if (n % 2 === 1) return widen(f(a.lo), f(a.hi), k, a.d);
  if (a.lo >= 0) return widen(f(a.lo), f(a.hi), k, a.d);
  if (a.hi <= 0) return widen(f(a.hi), f(a.lo), k, a.d);
  return iv(0, up(Math.max(f(a.lo), f(a.hi)), k), a.d);
}

export function ivPow(a, b) {
  const d = a.d || b.d;
  if (b.lo === b.hi && Number.isInteger(b.lo) && Math.abs(b.lo) <= 1024) return withDoubt(ivPowInt(a, b.lo), d);
  if (a.lo > 0) {
    const [lo, hi] = spread([Math.pow(a.lo, b.lo), Math.pow(a.lo, b.hi), Math.pow(a.hi, b.lo), Math.pow(a.hi, b.hi)]);
    return elem(lo, hi, d);
  }
  if (a.lo === 0 && b.lo > 0) return iv(0, up(Math.max(Math.pow(a.hi, b.lo), Math.pow(a.hi, b.hi)), ELEM_ULPS), d);
  return entire(true);
}
