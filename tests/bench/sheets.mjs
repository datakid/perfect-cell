export function sheetOf(problem) {
  const names = Array.from({ length: problem.n }, (_, j) => 'x' + (j + 1));
  const sum = a => {
    const parts = [];
    a.forEach((v, j) => {
      if (!v) return;
      const sign = v < 0 ? (parts.length ? ' - ' : '-') : parts.length ? ' + ' : '';
      parts.push(sign + (Math.abs(v) === 1 ? '' : Math.abs(v) + ' ') + names[j]);
    });
    return parts.length ? parts.join('') : '0';
  };
  const lines = ['minimize ' + sum(problem.c)];
  for (const r of problem.rows) lines.push(sum(r.a) + ' ' + r.op + ' ' + r.b);
  for (let j = 0; j < problem.n; j++) {
    const lo = problem.lo[j];
    const hi = problem.hi[j];
    if (lo > -Infinity && hi < Infinity) lines.push(names[j] + ' between ' + lo + ' and ' + hi);
    else if (lo > -Infinity) lines.push(names[j] + ' >= ' + lo);
    else if (hi < Infinity) lines.push(names[j] + ' <= ' + hi);
  }
  return lines.join('\n');
}
