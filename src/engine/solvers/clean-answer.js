import { residual } from '../audit/residual.js';

const DIGITS = 6;
const SLACK = 1e-15;
const LEVER = 10;

function candidates(v) {
  const out = [];
  const add = c => { if (Number.isFinite(c) && c !== v && !out.includes(c)) out.push(c); };
  add(0);
  for (let d = 1; d <= DIGITS; d++) add(Number(v.toPrecision(d)));
  return out;
}

export function cleanAnswer(M, R, x) {
  const sz = M.names.length + M.cons.length + 1;
  const goal = z => M.obj.sign * M.obj.f(M.run(z));
  const f0 = goal(x);
  const miss = residual(M, x);
  const cap = f0 + (SLACK + LEVER * miss) * Math.abs(f0);
  let cur = x.slice();
  for (let j = 0; j < cur.length; j++) {
    for (const c of candidates(cur[j])) {
      if (R.work > R.limit) return cur;
      R.work += 2 * sz;
      const z = cur.slice();
      z[j] = c;
      const f = goal(z);
      if (Number.isFinite(f) && f <= cap && residual(M, z) <= miss) { cur = z; break; }
    }
  }
  return cur;
}
