const gcd = (a, b) => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};
const norm = (n, d) => {
  if (d < 0n) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1n;
  return [n / g, d / g];
};
const add = (a, b) => norm(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
const sub = (a, b) => norm(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
const mul = (a, b) => norm(a[0] * b[0], a[1] * b[1]);
const div = (a, b) => {
  if (b[0] === 0n) throw new RangeError('division by zero');
  return norm(a[0] * b[1], a[1] * b[0]);
};
const cmp = (a, b) => {
  const l = a[0] * b[1], r = b[0] * a[1];
  return l < r ? -1 : l > r ? 1 : 0;
};
const ZERO = [0n, 1n];
const isZero = a => a[0] === 0n;

function parseDecimal(s) {
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(s.trim());
  if (!m || !(m[2] || m[3])) throw new TypeError('not a number: ' + s);
  const frac = m[3] || '', e = Number(m[4] || 0) - frac.length;
  const n = BigInt((m[2] || '0') + frac) * (m[1] === '-' ? -1n : 1n);
  return e >= 0 ? norm(n * 10n ** BigInt(e), 1n) : norm(n, 10n ** BigInt(-e));
}

export function parseQ(v) {
  if (typeof v === 'bigint') return [v, 1n];
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new TypeError('not finite');
    return parseDecimal(String(v));
  }
  const s = String(v);
  const slash = s.indexOf('/');
  return slash < 0 ? parseDecimal(s) : div(parseDecimal(s.slice(0, slash)), parseDecimal(s.slice(slash + 1)));
}

export function showQ(q) {
  return q[1] === 1n ? String(q[0]) : q[0] + '/' + q[1];
}

function solveSquare(M, r) {
  const n = r.length;
  const A = M.map((row, i) => [...row, r[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    while (p < n && isZero(A[p][c])) p++;
    if (p === n) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = 0; i < n; i++) {
      if (i === c || isZero(A[i][c])) continue;
      const f = div(A[i][c], A[c][c]);
      for (let k = c; k <= n; k++) A[i][k] = sub(A[i][k], mul(f, A[c][k]));
    }
  }
  return A.map((row, i) => div(row[n], row[i]));
}

function combinations(total, k, visit) {
  const pick = [];
  const go = start => {
    if (pick.length === k) return visit(pick);
    for (let i = start; i <= total - (k - pick.length); i++) {
      pick.push(i);
      go(i + 1);
      pick.pop();
    }
    return undefined;
  };
  go(0);
}

function enumerate(n, cons, c) {
  const seen = new Map();
  let best = null;
  const dot = (a, x) => a.reduce((s, v, j) => add(s, mul(v, x[j])), ZERO);
  combinations(cons.length, n, pick => {
    const x = solveSquare(pick.map(i => cons[i].a), pick.map(i => cons[i].b));
    if (!x) return;
    const key = x.map(showQ).join(',');
    if (seen.has(key)) return;
    for (const k of cons) {
      const s = cmp(dot(k.a, x), k.b);
      if (k.op === '=' ? s !== 0 : k.op === '<=' ? s > 0 : s < 0) {
        seen.set(key, null);
        return;
      }
    }
    const value = dot(c, x);
    seen.set(key, { x, value });
    if (!best || cmp(value, best) < 0) best = value;
  });
  const vertices = [...seen.values()].filter(Boolean);
  return { best, vertices };
}

function build(problem, artificial) {
  const n = problem.n;
  const cons = problem.rows.map(r => ({ a: r.a.map(parseQ), b: parseQ(r.b), op: r.op }));
  const unit = j => Array.from({ length: n }, (_, i) => (i === j ? [1n, 1n] : ZERO));
  const touched = new Set();
  for (let j = 0; j < n; j++) {
    const lo = problem.lo ? problem.lo[j] : -Infinity, hi = problem.hi ? problem.hi[j] : Infinity;
    if (lo > -Infinity) cons.push({ a: unit(j), b: parseQ(lo), op: '>=' });
    else if (artificial !== null) {
      cons.push({ a: unit(j), b: [-artificial, 1n], op: '>=' });
      touched.add(j);
    }
    if (hi < Infinity) cons.push({ a: unit(j), b: parseQ(hi), op: '<=' });
    else if (artificial !== null) {
      cons.push({ a: unit(j), b: [artificial, 1n], op: '<=' });
      touched.add(j);
    }
  }
  return { cons, touched };
}

export function solveByVertices(problem) {
  const n = problem.n;
  if (n < 1 || n > 6 || problem.rows.length > 12) throw new RangeError('vertex enumeration is limited to n <= 6 and m <= 12');
  const c = problem.c.map(parseQ);
  const open = Array.from({ length: n }, (_, j) => (problem.lo ? problem.lo[j] : -Infinity) === -Infinity || (problem.hi ? problem.hi[j] : Infinity) === Infinity).some(Boolean);
  const first = build(problem, open ? 10n ** 9n : null);
  const a = enumerate(n, first.cons, c);
  if (!a.vertices.length) return { status: 'infeasible', value: null, x: null, vertices: [] };
  if (open) {
    const second = build(problem, 10n ** 10n);
    const b = enumerate(n, second.cons, c);
    if (cmp(a.best, b.best) !== 0) return { status: 'unbounded', value: null, x: null, vertices: [] };
  }
  const atEdge = (v, big) => [...first.touched].some(j => v.x[j][1] === 1n && (v.x[j][0] === big || v.x[j][0] === -big));
  const optimal = a.vertices.filter(v => cmp(v.value, a.best) === 0);
  const inside = open ? optimal.filter(v => !atEdge(v, 10n ** 9n)) : optimal;
  const keep = inside.length ? inside : optimal;
  const vertices = keep.map(v => v.x.map(showQ));
  return { status: 'optimal', value: showQ(a.best), x: vertices[0], vertices };
}
