export const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function randomQP(r) {
  const n = 1 + Math.floor(r() * 3);
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const B = Array.from({ length: n }, () => Array.from({ length: n }, () => int(-2, 2)));
  const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => B.reduce((s, row) => s + row[i] * row[j], 0) + (i === j ? 1 : 0)));
  const g = Array.from({ length: n }, () => int(-6, 6));
  const rows = [];
  for (let k = int(0, 3); k > 0; k--) {
    const a = Array.from({ length: n }, () => int(-2, 2));
    if (a.every(v => v === 0)) a[int(0, n - 1)] = 1;
    rows.push({ a, op: ['<=', '>=', '='][int(0, 2)], b: int(-4, 4) });
  }
  return { n, H, g, rows, k0: int(-5, 5) };
}

export function sheetOf({ n, H, g, rows, k0 }) {
  const x = i => 'x' + (i + 1);
  const terms = [];
  for (let i = 0; i < n; i++) {
    terms.push(g[i] + '*' + x(i));
    terms.push(H[i][i] + '/2*' + x(i) + '^2');
    for (let j = i + 1; j < n; j++) terms.push(H[i][j] + '*' + x(i) + '*' + x(j));
  }
  terms.push(String(k0));
  const lines = ['minimize ' + terms.join(' + ')];
  for (const r of rows) lines.push(r.a.map((v, i) => v + '*' + x(i)).join(' + ') + ' ' + r.op + ' ' + r.b);
  return lines.join('\n');
}
