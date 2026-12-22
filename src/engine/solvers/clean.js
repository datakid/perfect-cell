const DIGITS = 8;
const RESIDUAL = 1e-12;
const GOAL = 4e-16;
const REPAIR = 16;
const NEAR = 1e-5;
const BETWEEN = [0.381966, 0.5];

function slackOf(c, E) {
  return RESIDUAL * (1 + Math.abs(c.l(E)) + Math.abs(c.r(E)));
}

function rulesHold(M, z) {
  const E = M.run(z);
  return M.cons.every(c => {
    const d = (c.l(E) - c.r(E)) * c.s;
    if (!Number.isFinite(d)) return false;
    if (c.op === '=') return Math.abs(d) <= slackOf(c, E);
    const v = c.op === '<' ? d : -d;
    return c.strict && !c.tightened ? v < -Math.min(M.tol.audit, 1e-9) : v <= 0;
  });
}

function breach(M, z) {
  const E = M.run(z);
  return M.cons.reduce((worst, c) => {
    const d = (c.l(E) - c.r(E)) * c.s;
    return Math.max(worst, c.op === '=' ? Math.abs(d) : c.op === '<' ? d : -d);
  }, 0);
}

export function cleanPoint(M, x) {
  const goal = z => (M.obj ? M.obj.sign * M.obj.f(M.run(z)) : 0);
  const base = goal(x);
  const limit = base + GOAL * (1 + Math.abs(base)) + REPAIR * breach(M, x);
  const acceptable = z => rulesHold(M, z) && Number.isFinite(goal(z)) && goal(z) <= limit;
  let z = Array.from(x, v => (v === 0 ? 0 : v));
  const sameRoot = (j, v) => M.obj || Math.abs(v - z[j]) <= NEAR * (1 + Math.abs(z[j])) || BETWEEN.every(t => {
    const p = z.slice();
    p[j] += (v - z[j]) * t;
    return rulesHold(M, p);
  });
  for (let j = 0; j < z.length; j++) {
    const options = [0, M.g0[j], ...Array.from({ length: DIGITS }, (_, d) => Number(z[j].toPrecision(d + 1)))];
    for (const v of options) {
      if (v === z[j] || !Number.isFinite(v)) continue;
      const next = z.slice();
      next[j] = v;
      if (acceptable(next) && sameRoot(j, v)) {
        z = next;
        break;
      }
    }
  }
  return z;
}
