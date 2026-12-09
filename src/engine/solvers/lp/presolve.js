const TOL = 1e-9;
const MAX_PASSES = 20;
const KEY_DIGITS = 12;

const infeasible = reason => ({ status: 'infeasible', reason });

function normalized(a, cols) {
  const nz = cols.filter(j => a[j] !== 0);
  if (nz.length === 0) return null;
  const scale = 1 / a[nz[0]];
  return { key: nz.map(j => j + ':' + (a[j] * scale).toPrecision(KEY_DIGITS)).join(','), scale };
}

export function presolve(problem, options = {}) {
  const tol = options.tol ?? TOL;
  const { n } = problem;
  const m = problem.rows.length;
  const lo = Float64Array.from(problem.lo);
  const hi = Float64Array.from(problem.hi);
  const b = Float64Array.from(problem.rows.map(r => r.b));
  const op = problem.rows.map(r => r.op);
  const rowAlive = new Uint8Array(m).fill(1);
  const colAlive = new Uint8Array(n).fill(1);
  const stack = [];
  let changed = true;

  const aliveCols = () => Array.from({ length: n }, (_, j) => j).filter(j => colAlive[j]);
  const slack = v => tol * (1 + Math.abs(v));

  const rowSense = (i, activityLow, activityHigh) => {
    if (op[i] === '<=') return activityLow > b[i] + slack(b[i]) ? 'infeasible' : activityHigh <= b[i] + slack(b[i]) ? 'redundant' : 'binding';
    if (op[i] === '>=') return activityHigh < b[i] - slack(b[i]) ? 'infeasible' : activityLow >= b[i] - slack(b[i]) ? 'redundant' : 'binding';
    return activityLow > b[i] + slack(b[i]) || activityHigh < b[i] - slack(b[i]) ? 'infeasible' : 'binding';
  };

  const dropRow = (i, step) => {
    rowAlive[i] = 0;
    stack.push({ ...step, row: i });
    changed = true;
  };

  const tighten = (j, newLo, newHi, row) => {
    const fromLo = newLo > lo[j] + slack(lo[j]) || (lo[j] === -Infinity && newLo > -Infinity);
    const fromHi = newHi < hi[j] - slack(hi[j]) || (hi[j] === Infinity && newHi < Infinity);
    if (fromLo) lo[j] = newLo;
    if (fromHi) hi[j] = newHi;
    return { lo: fromLo ? newLo : null, hi: fromHi ? newHi : null, row };
  };

  const singleton = (i, j) => {
    const a = problem.rows[i].a[j];
    const value = b[i] / a;
    const toHi = op[i] === '<=' ? a > 0 : op[i] === '>=' ? a < 0 : true;
    const toLo = op[i] === '<=' ? a < 0 : op[i] === '>=' ? a > 0 : true;
    const set = tighten(j, toLo ? value : -Infinity, toHi ? value : Infinity, i);
    if (lo[j] > hi[j] + slack(hi[j])) return false;
    dropRow(i, { kind: 'singleton', col: j, coef: a, boundLo: set.lo, boundHi: set.hi });
    return true;
  };

  for (let pass = 0; changed && pass < MAX_PASSES; pass++) {
    changed = false;
    const cols = aliveCols();
    for (let i = 0; i < m; i++) {
      if (!rowAlive[i]) continue;
      const nz = cols.filter(j => problem.rows[i].a[j] !== 0);
      if (nz.length === 0) {
        const ok = op[i] === '<=' ? b[i] >= -slack(b[i]) : op[i] === '>=' ? b[i] <= slack(b[i]) : Math.abs(b[i]) <= slack(b[i]);
        if (!ok) return infeasible({ row: i, why: 'empty' });
        dropRow(i, { kind: 'empty' });
      } else if (nz.length === 1) {
        if (!singleton(i, nz[0])) return infeasible({ row: i, why: 'bound', col: nz[0] });
      } else {
        let low = 0;
        let high = 0;
        for (const j of nz) {
          const a = problem.rows[i].a[j];
          low += a > 0 ? a * lo[j] : a * hi[j];
          high += a > 0 ? a * hi[j] : a * lo[j];
        }
        const sense = rowSense(i, low, high);
        if (sense === 'infeasible') return infeasible({ row: i, why: 'activity' });
        if (sense === 'redundant') dropRow(i, { kind: 'redundant' });
      }
    }
    for (const j of cols) {
      if (!colAlive[j] || hi[j] - lo[j] > slack(lo[j]) || !Number.isFinite(lo[j])) continue;
      const value = lo[j];
      colAlive[j] = 0;
      stack.push({ kind: 'fixed', col: j, value });
      for (let i = 0; i < m; i++) if (problem.rows[i].a[j] !== 0) b[i] -= problem.rows[i].a[j] * value;
      changed = true;
    }
    const seen = new Map();
    const live = aliveCols();
    for (let i = 0; i < m; i++) {
      if (!rowAlive[i]) continue;
      const norm = normalized(problem.rows[i].a, live);
      if (!norm) continue;
      const flip = norm.scale < 0;
      const sense = flip ? (op[i] === '<=' ? '>=' : op[i] === '>=' ? '<=' : '=') : op[i];
      const value = b[i] * norm.scale;
      const prior = seen.get(norm.key + sense);
      const eqPrior = seen.get(norm.key + '=');
      if (sense !== '=' && eqPrior) {
        const holds = sense === '<=' ? eqPrior.value <= value + slack(value) : eqPrior.value >= value - slack(value);
        if (!holds) return infeasible({ row: i, why: 'duplicate' });
        dropRow(i, { kind: 'duplicate', keeper: eqPrior.row });
        continue;
      }
      if (prior) {
        const keepNew = sense === '<=' ? value < prior.value : sense === '>=' ? value > prior.value : false;
        if (sense === '=' && Math.abs(value - prior.value) > slack(value)) return infeasible({ row: i, why: 'duplicate' });
        const [gone, kept] = keepNew ? [prior.row, i] : [i, prior.row];
        dropRow(gone, { kind: 'duplicate', keeper: kept });
        seen.set(norm.key + sense, keepNew ? { row: i, value } : prior);
      } else {
        seen.set(norm.key + sense, { row: i, value });
      }
    }
  }

  const keptRows = [];
  for (let i = 0; i < m; i++) if (rowAlive[i]) keptRows.push(i);
  const keptCols = aliveCols();
  const reduced = {
    n: keptCols.length,
    rows: keptRows.map(i => ({ a: keptCols.map(j => problem.rows[i].a[j]), op: op[i], b: b[i] })),
    lo: keptCols.map(j => lo[j]),
    hi: keptCols.map(j => hi[j]),
    c: keptCols.map(j => problem.c[j])
  };
  return { status: 'reduced', reduced, stack, keptRows, keptCols, original: problem, bounds: { lo, hi } };
}

export function postsolve(pre, solution) {
  const { original: p, stack, keptRows, keptCols } = pre;
  const n = p.n;
  const m = p.rows.length;
  const x = new Float64Array(n);
  keptCols.forEach((j, k) => {
    x[j] = solution.x[k];
  });
  for (const step of stack) if (step.kind === 'fixed') x[step.col] = step.value;
  let y = null;
  let d = null;
  if (solution.y) {
    y = new Float64Array(m);
    keptRows.forEach((i, k) => {
      y[i] = solution.y[k];
    });
    const rest = Float64Array.from(p.c);
    for (let i = 0; i < m; i++) {
      if (y[i] === 0) continue;
      for (let j = 0; j < n; j++) rest[j] -= y[i] * p.rows[i].a[j];
    }
    for (let k = stack.length - 1; k >= 0; k--) {
      const step = stack[k];
      if (step.kind !== 'singleton') continue;
      const j = step.col;
      const atLo = step.boundLo !== null && Math.abs(x[j] - step.boundLo) <= TOL * (1 + Math.abs(step.boundLo));
      const atHi = step.boundHi !== null && Math.abs(x[j] - step.boundHi) <= TOL * (1 + Math.abs(step.boundHi));
      const wanted = (atLo && rest[j] > 0) || (atHi && rest[j] < 0);
      if (!wanted) continue;
      y[step.row] = rest[j] / step.coef;
      for (let t = 0; t < n; t++) rest[t] -= y[step.row] * p.rows[step.row].a[t];
    }
    d = Float64Array.from(p.c);
    for (let i = 0; i < m; i++) {
      if (y[i] === 0) continue;
      for (let j = 0; j < n; j++) d[j] -= y[i] * p.rows[i].a[j];
    }
  }
  let f = 0;
  for (let j = 0; j < n; j++) f += p.c[j] * x[j];
  return { x, f, y, d };
}
