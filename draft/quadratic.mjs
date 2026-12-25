import { q, cmp, add, mul, div, sub, neg, qdot, exactSolve } from './exact.mjs';

const zero = q(0n);
export function isPSD(H, spend = () => true) {
  const n = H.length;
  if (!H.every(r => r.length === n && r.every(v => typeof v?.n === 'bigint' && v.d > 0n))) return false;
  if (H.some((row, i) => row.some((v, j) => cmp(v, H[j][i]) !== 0))) return false;
  const S = H.map(row => [...row]);
  for (let k = 0; k < n; k++) {
    if (!spend((n - k) ** 2)) return null;
    const p = S[k][k];
    if (p.n < 0n) return false;
    if (p.n === 0n) {
      if (S[k].slice(k + 1).some(x => x.n !== 0n)) return false;
      continue;
    }
    for (let i = k + 1; i < n; i++) {
      const s = div(S[i][k], p);
      for (let j = i; j < n; j++) S[i][j] = S[j][i] = sub(S[i][j], mul(s, S[k][j]));
    }
  }
  return true;
}

export function checkKKT({ H, c, A, b, G, h }, { x, lambda, mu }, spend) {
  const n = c.length;
  if (x.length !== n || H.length !== n || A.length !== b.length || G.length !== h.length || lambda.length !== b.length || mu.length !== h.length || [...A, ...G].some(r => r.length !== n)) return false;
  if (isPSD(H, spend) !== true) return false;
  if (A.some((row, i) => cmp(qdot(row, x), b[i]) !== 0)) return false;
  for (let i = 0; i < G.length; i++) {
    const slack = sub(h[i], qdot(G[i], x));
    if (slack.n < 0n || mu[i].n < 0n || (slack.n !== 0n && mu[i].n !== 0n)) return false;
  }
  return x.every((_, j) => add(add(add(qdot(H[j], x), c[j]), qdot(A.map(r => r[j]), lambda)), qdot(G.map(r => r[j]), mu)).n === 0n);
}

export function fitActiveSet({ H, c, A, b, G, h }, active, budget) {
  const n = c.length;
  if (new Set(active).size !== active.length || active.some(i => !Number.isInteger(i) || i < 0 || i >= G.length)) return null;
  const rows = [...A, ...active.map(i => G[i])];
  const K = H.map((row, j) => [...row, ...rows.map(r => r[j])]);
  for (const row of rows) K.push([...row, ...rows.map(() => zero)]);
  const ans = exactSolve(K, [...c.map(neg), ...b, ...active.map(i => h[i])], budget);
  if (!ans) return null;
  const mu = G.map(() => zero);
  active.forEach((i, j) => { mu[i] = ans[n + A.length + j]; });
  return { x: ans.slice(0, n), lambda: ans.slice(n, n + A.length), mu };
}
