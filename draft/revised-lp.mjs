function factor(B) {
  const size = B.length, lu = B.map(row => [...row]), permutation = B.map((_, i) => i);
  for (let k = 0; k < size; k++) {
    let p = k;
    for (let i = k + 1; i < size; i++) if (Math.abs(lu[i][k]) > Math.abs(lu[p][k])) p = i;
    if (!Number.isFinite(lu[p][k]) || Math.abs(lu[p][k]) <= Number.MIN_VALUE) return null;
    [lu[k], lu[p]] = [lu[p], lu[k]];
    [permutation[k], permutation[p]] = [permutation[p], permutation[k]];
    for (let i = k + 1; i < size; i++) {
      lu[i][k] /= lu[k][k];
      for (let j = k + 1; j < size; j++) lu[i][j] -= lu[i][k] * lu[k][j];
    }
  }
  function solve(b) {
    const x = permutation.map(i => b[i]);
    for (let i = 0; i < size; i++) for (let j = 0; j < i; j++) x[i] -= lu[i][j] * x[j];
    for (let i = size - 1; i >= 0; i--) {
      for (let j = i + 1; j < size; j++) x[i] -= lu[i][j] * x[j];
      x[i] /= lu[i][i];
    }
    return x;
  }
  function transpose(b) {
    const z = [...b], out = Array(size);
    for (let i = 0; i < size; i++) {
      for (let j = 0; j < i; j++) z[i] -= lu[j][i] * z[j];
      z[i] /= lu[i][i];
    }
    for (let i = size - 1; i >= 0; i--) for (let j = i + 1; j < size; j++) z[i] -= lu[j][i] * z[j];
    for (let i = 0; i < size; i++) out[permutation[i]] = z[i];
    return out;
  }
  return { solve, transpose };
}
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
export function revisedPrimal(columns, b, c, initialBasis, { tolerance = 1e-9, spend } = {}) {
  const n = columns.length, m = b.length, basis = [...initialBasis];
  if (typeof spend !== 'function' || !Number.isFinite(tolerance) || tolerance < 0 || n !== c.length || basis.length !== m || new Set(basis).size !== m || basis.some(j => !Number.isSafeInteger(j) || j < 0 || j >= n) || !columns.every(col => col.length === m && col.every(Number.isFinite)) || !b.every(Number.isFinite) || !c.every(Number.isFinite)) throw new RangeError('Invalid standard LP');
  let last = null;
  while (spend(1 + m ** 3 + m * n)) {
    const B = Array.from(b, (_, i) => basis.map(j => columns[j][i]));
    const lu = factor(B);
    if (!lu) return { kind: 'numerical', last };
    const xB = lu.solve(b), y = lu.transpose(basis.map(j => c[j]));
    if (xB.some(v => !Number.isFinite(v) || v < -tolerance) || !y.every(Number.isFinite) || B.some((row, i) => Math.abs(dot(row, xB) - b[i]) > tolerance * (1 + Math.abs(b[i])))) return { kind: 'numerical', last };
    const x = new Float64Array(n);
    basis.forEach((j, i) => { x[j] = xB[i]; });
    last = { basis: [...basis], x, y };
    const basic = new Set(basis);
    let entering = -1;
    for (let j = 0; j < n; j++) if (!basic.has(j)) {
      const reduced = c[j] - dot(columns[j], y);
      if (!Number.isFinite(reduced)) return { kind: 'numerical', last };
      if (reduced > tolerance) { entering = j; break; }
    }
    if (entering < 0) return { kind: 'optimal-candidate', ...last };
    const d = lu.solve(columns[entering]);
    if (!d.every(Number.isFinite)) return { kind: 'numerical', last };
    let leaving = -1, best = Infinity;
    for (let i = 0; i < m; i++) if (d[i] > 0) {
      const theta = Math.max(0, xB[i]) / d[i];
      if (!Number.isFinite(theta)) return { kind: 'numerical', last };
      if (theta < best || (theta === best && basis[i] < basis[leaving])) { best = theta; leaving = i; }
    }
    if (leaving < 0) {
      const ray = new Float64Array(n);
      ray[entering] = 1;
      basis.forEach((j, i) => { ray[j] = -d[i]; });
      return { kind: 'ray-candidate', ...last, ray };
    }
    basis[leaving] = entering;
  }
  return { kind: 'budget', last };
}
