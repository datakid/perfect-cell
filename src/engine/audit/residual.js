import { environment, evaluate } from './evaluate.js';

export function residual(M, x) {
  const E = environment(M, x);
  let v = 0;
  for (const c of M.cons) {
    const d = (evaluate(c.la, E) - evaluate(c.ra, E)) * c.s;
    v = Math.max(v, c.op === '=' ? Math.abs(d) : c.op === '<' ? d : -d);
  }
  for (const i of M.ints) v = Math.max(v, Math.abs(x[i] - Math.round(x[i])));
  return v;
}
