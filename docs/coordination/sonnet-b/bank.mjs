const rng = seed => () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};

const span = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);

const lattice = (id, task, family, lines, vars, tests, goal, note) => {
  const names = Object.keys(vars);
  let feasible = false, best = null;
  const walk = (k, p) => {
    if (k === names.length) {
      if (tests.every(t => t(p))) {
        feasible = true;
        if (goal) { const v = goal.fn(p); if (best === null || (goal.dir === 'max' ? v > best : v < best)) best = v; }
      }
      return;
    }
    for (const v of vars[names[k]]) walk(k + 1, { ...p, [names[k]]: v });
  };
  walk(0, {});
  const expect = !feasible ? { status: 'infeasible' } : goal ? { status: 'optimal', f: best } : { status: 'feasible' };
  return { id, task, family, sheet: lines.join('\n'), expect, check: p => tests.every(t => t(p)), note };
};

const poly = (cs, v) => {
  let s = '';
  cs.forEach((c, k) => {
    if (c === 0) return;
    const body = k === 0 ? String(Math.abs(c)) : (Math.abs(c) === 1 ? '' : Math.abs(c) + ' * ') + (k === 1 ? v : v + '^' + k);
    s += s === '' ? (c < 0 ? '-' : '') + body : (c < 0 ? ' - ' : ' + ') + body;
  });
  return s;
};
const evalPoly = (cs, x) => cs.reduce((a, c, k) => a + c * x ** k, 0);

const golden = (f, lo, hi, dir) => {
  const g = (Math.sqrt(5) - 1) / 2;
  let a = lo, b = hi, c = b - g * (b - a), d = a + g * (b - a);
  const better = (u, v) => (dir === 'max' ? u > v : u < v);
  for (let i = 0; i < 200; i++) {
    if (better(f(c), f(d))) { b = d; } else { a = c; }
    c = b - g * (b - a); d = a + g * (b - a);
  }
  const x = (a + b) / 2;
  return { x, f: f(x) };
};

const best1d = (f, lo, hi, dir, extra = []) => {
  const N = 40000, pts = [lo, hi, ...extra.filter(e => e >= lo && e <= hi)];
  for (let i = 0; i <= N; i++) pts.push(lo + (hi - lo) * i / N);
  const better = (u, v) => (dir === 'max' ? u > v : u < v);
  let bx = pts[0], bf = f(bx);
  for (const x of pts) { const v = f(x); if (better(v, bf)) { bx = x; bf = v; } }
  const h = (hi - lo) / N;
  const r = golden(f, Math.max(lo, bx - h), Math.min(hi, bx + h), dir);
  return better(r.f, bf) ? r : { x: bx, f: bf };
};

const best2d = (f, box, dir) => {
  const [[xl, xh], [yl, yh]] = box, N = 900;
  const better = (u, v) => (dir === 'max' ? u > v : u < v);
  let bx = xl, by = yl, bf = f(xl, yl);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const x = xl + (xh - xl) * i / N, y = yl + (yh - yl) * j / N, v = f(x, y);
    if (better(v, bf)) { bx = x; by = y; bf = v; }
  }
  let sx = (xh - xl) / N * 2, sy = (yh - yl) / N * 2;
  for (let it = 0; it < 40; it++) {
    let nx = bx, ny = by, nf = bf;
    for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
      const x = Math.min(xh, Math.max(xl, bx + sx * i / 10)), y = Math.min(yh, Math.max(yl, by + sy * j / 10)), v = f(x, y);
      if (better(v, nf)) { nx = x; ny = y; nf = v; }
    }
    bx = nx; by = ny; bf = nf; sx *= 0.6; sy *= 0.6;
  }
  return { x: bx, y: by, f: bf };
};

const ints = (lo, hi) => span(Math.ceil(lo), Math.floor(hi));

export function bank() {
  const out = [];
  const W = span(-40, 40), W3 = span(-15, 15);

  out.push(lattice('b-L1b-01', 'L1b', 'strict-set', ['x in {1, 3, 7}', 'x < 3', 'maximize x'], { x: [1, 3, 7] }, [p => p.x < 3], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-02', 'L1b', 'strict-set', ['x in {1, 3, 7}', 'x > 3', 'minimize x'], { x: [1, 3, 7] }, [p => p.x > 3], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L1b-03', 'L1b', 'strict-set', ['x in {-4, 0, 2.5, 6}', 'x < 6', 'maximize x'], { x: [-4, 0, 2.5, 6] }, [p => p.x < 6], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-04', 'L1b', 'strict-set', ['x in {2, 4, 6}', 'x >= 2', 'x > 2', 'minimize x'], { x: [2, 4, 6] }, [p => p.x > 2], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L1b-05', 'L1b', 'strict-whole', ['x is whole', 'x / 2 > 1.5', 'minimize x'], { x: W }, [p => p.x > 3], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L1b-06', 'L1b', 'strict-derived', ['x is whole', 'y = x / 2', 'y > 1.5', 'minimize x'], { x: W }, [p => p.x > 3], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L1b-07', 'L1b', 'strict-whole', ['x is whole', '3 * x > 10', 'minimize x'], { x: W }, [p => 3 * p.x > 10], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L1b-08', 'L1b', 'strict-whole', ['x is whole', '3 * x < 12', 'maximize x'], { x: W }, [p => 3 * p.x < 12], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-09', 'L1b', 'strict-decimal', ['x is whole', '0.1 * x < 0.3', 'maximize x'], { x: W }, [p => 10 * p.x < 30], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-10', 'L1b', 'strict-whole', ['x is whole', 'x > 2.5', 'x < 3.5', 'minimize x'], { x: W }, [p => p.x > 2.5, p => p.x < 3.5], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L1b-11', 'L1b', 'strict-empty', ['x is whole', 'x > 2', 'x < 3'], { x: W }, [p => p.x > 2, p => p.x < 3], null));
  out.push(lattice('b-L1b-12', 'L1b', 'strict-set', ['x in {1, 2, 3}', 'x > 1', 'x < 3', 'maximize x'], { x: [1, 2, 3] }, [p => p.x > 1, p => p.x < 3], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-13', 'L1b', 'strict-two', ['x, y are whole', 'x >= 0', 'y >= 0', '2.5 * x + 3 * y < 2.5', 'maximize x + y'], { x: span(0, 12), y: span(0, 12) }, [p => 2.5 * p.x + 3 * p.y < 2.5], { dir: 'max', fn: p => p.x + p.y }));
  out.push(lattice('b-L1b-14', 'L1b', 'strict-two', ['x, y are whole', 'x >= 0', 'y >= 0', 'x + y < 7', 'x - y > 1', 'maximize y'], { x: span(0, 12), y: span(0, 12) }, [p => p.x + p.y < 7, p => p.x - p.y > 1], { dir: 'max', fn: p => p.y }));
  out.push(lattice('b-L1b-15', 'L1b', 'strict-two', ['x, y are whole', 'x >= 0', 'y >= 0', 'x + 2 * y > 8', '3 * x + y < 20', 'minimize x + y'], { x: span(0, 25), y: span(0, 25) }, [p => p.x + 2 * p.y > 8, p => 3 * p.x + p.y < 20], { dir: 'min', fn: p => p.x + p.y }));
  out.push(lattice('b-L1b-16', 'L1b', 'strict-set', ['x in {1, 3, 7}', 'y in {2, 4}', 'x + y < 9', 'x + y > 5', 'maximize x + y'], { x: [1, 3, 7], y: [2, 4] }, [p => p.x + p.y < 9, p => p.x + p.y > 5], { dir: 'max', fn: p => p.x + p.y }));
  out.push(lattice('b-L1b-17', 'L1b', 'strict-set', ['x in {0, 5, 10}', 'x < 10', 'x > 0', 'maximize x'], { x: [0, 5, 10] }, [p => p.x < 10, p => p.x > 0], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-18', 'L1b', 'whole-equality', ['x is whole', '2 * x = 5'], { x: W }, [p => 2 * p.x === 5], null));
  out.push(lattice('b-L1b-19', 'L1b', 'strict-box', ['x is whole', 'x between 0 and 10', 'x > 9.5', 'minimize x'], { x: span(0, 10) }, [p => p.x > 9.5], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L1b-20', 'L1b', 'strict-box', ['x is whole', 'x between -10 and 10', '-x > 2.5', 'maximize x'], { x: span(-10, 10) }, [p => -p.x > 2.5], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-21', 'L1b', 'strict-empty', ['x, y are whole', 'x > y', 'x < y + 1'], { x: span(-6, 6), y: span(-6, 6) }, [p => p.x > p.y, p => p.x < p.y + 1], null));
  out.push(lattice('b-L1b-22', 'L1b', 'strict-set', ['x in {1, 3, 7}', 'x * 2 < 6', 'maximize x'], { x: [1, 3, 7] }, [p => p.x * 2 < 6], { dir: 'max', fn: p => p.x }));
  out.push(lattice('b-L1b-23', 'L1b', 'strict-derived', ['x in {1, 3, 7}', 'y = x + 1', 'y < 4', 'maximize x'], { x: [1, 3, 7] }, [p => p.x + 1 < 4], { dir: 'max', fn: p => p.x }));

  const t15 = [[9.5, 3.5, 1, 2], [9.5, 3.5, 1, 1], [10.25, 2.25, 1, 3], [7.75, 4.9, 2, 1], [12.5, 0.5, 1, 1], [8.1, 2.9, 3, 1]];
  t15.forEach(([a, b, k1, k2], i) => {
    out.push(lattice(`b-L2-${String(i + 1).padStart(2, '0')}`, 'L2', 'whole-nolower', ['x, y are whole', `x + y <= ${a}`, `y <= ${b}`, `maximize ${k1} * x + ${k1 + k2} * y`], { x: W, y: W }, [p => p.x + p.y <= a, p => p.y <= b], { dir: 'max', fn: p => k1 * p.x + (k1 + k2) * p.y }));
  });
  out.push(lattice('b-L2-07', 'L2', 'whole-nolower3', ['x, y, z are whole', 'x + y + z <= 10.5', 'y + z <= 4.5', 'z <= 2.5', 'maximize x + 2 * y + 3 * z'], { x: W3, y: W3, z: W3 }, [p => p.x + p.y + p.z <= 10.5, p => p.y + p.z <= 4.5, p => p.z <= 2.5], { dir: 'max', fn: p => p.x + 2 * p.y + 3 * p.z }));
  out.push(lattice('b-L2-08', 'L2', 'whole-nolower3', ['x, y, z are whole', 'x + y + z <= 10.5', 'x + y <= 7.5', 'x <= 3.5', 'maximize x + y + z'], { x: W3, y: W3, z: W3 }, [p => p.x + p.y + p.z <= 10.5, p => p.x + p.y <= 7.5, p => p.x <= 3.5], { dir: 'max', fn: p => p.x + p.y + p.z }));
  out.push(lattice('b-L2-09', 'L2', 'degenerate', ['x >= 0', 'y >= 0', 'x + y <= 4', 'x + y <= 4', 'x + y <= 4', 'x <= 2', 'y <= 2', 'maximize x + y'], { x: span(0, 4), y: span(0, 4) }, [p => p.x + p.y <= 4, p => p.x <= 2, p => p.y <= 2], { dir: 'max', fn: p => p.x + p.y }, 'real unknowns; optimum value only'));
  out.push(lattice('b-L2-10', 'L2', 'equalities', ['x + y = 3', 'y + z = 5', 'x + z = 4', 'minimize x'], { x: [1], y: [2], z: [3] }, [p => p.x + p.y === 3, p => p.y + p.z === 5, p => p.x + p.z === 4], { dir: 'min', fn: p => p.x }));
  out.push(lattice('b-L2-11', 'L2', 'decimal-float', ['x, y are whole', 'x >= 0', 'y >= 0', '0.1 * x + 0.2 * y <= 0.3', 'maximize x + y'], { x: span(0, 12), y: span(0, 12) }, [p => p.x + 2 * p.y <= 3], { dir: 'max', fn: p => p.x + p.y }));
  out.push(lattice('b-L2-12', 'L2', 'decimal-float', ['x, y are whole', 'x >= 0', 'y >= 0', '0.7 * x + 0.1 * y <= 2.1', 'maximize 7 * x + y'], { x: span(0, 12), y: span(0, 40) }, [p => 7 * p.x + p.y <= 21], { dir: 'max', fn: p => 7 * p.x + p.y }));

  const big = (id, n, extra, whole, dec, seed) => {
    const r = rng(seed), lines = [], u = [], c = [];
    for (let i = 1; i <= n; i++) {
      const ui = dec ? Math.round((1 + r() * 9) * 100) / 100 : 1 + Math.floor(r() * 9) + (whole ? 0.5 : 0);
      u.push(ui); c.push((r() < 0.75 ? 1 : -1) * (1 + Math.floor(r() * 7)));
    }
    if (whole) lines.push(Array.from({ length: n }, (_, i) => 'v' + (i + 1)).join(', ') + ' are whole');
    lines.push('maximize ' + c.map((k, i) => (i === 0 ? (k < 0 ? '-' : '') : k < 0 ? ' - ' : ' + ') + Math.abs(k) + ' * v' + (i + 1)).join(''));
    for (let i = 1; i <= n; i++) lines.push(`v${i} >= 0`, `v${i} <= ${u[i - 1]}`);
    for (let k = 0; k < extra; k++) {
      const idx = [], co = [];
      for (let i = 0; i < n; i++) if (r() < 0.2) { idx.push(i); co.push(1 + Math.floor(r() * 5)); }
      if (!idx.length) { idx.push(0); co.push(1); }
      const cap = Math.ceil(co.reduce((s, a, j) => s + a * u[idx[j]], 0)) + 3;
      lines.push(idx.map((i, j) => (j ? ' + ' : '') + co[j] + ' * v' + (i + 1)).join('') + ' <= ' + cap);
    }
    const f = c.reduce((s, k, i) => s + (k > 0 ? k * (whole ? Math.floor(u[i]) : u[i]) : 0), 0);
    out.push({ id, task: 'L2', family: whole ? 'big-whole' : 'big-real', sheet: lines.join('\n'), expect: { status: 'optimal', f }, check: null, note: `n=${n} rules=${2 * n + extra}` });
  };
  big('b-L2-13', 40, 50, false, false, 11);
  big('b-L2-14', 40, 50, false, true, 12);
  big('b-L2-15', 40, 50, true, false, 13);
  big('b-L2-16', 80, 20, false, false, 14);
  big('b-L2-17', 20, 25, true, false, 15);
  {
    const lines = ['maximize v1'];
    for (let i = 1; i <= 40; i++) lines.push(`v${i} >= 0`);
    out.push({ id: 'b-L2-18', task: 'L2', family: 'unbounded', sheet: lines.join('\n'), expect: { status: 'unbounded' }, check: null });
    const l2 = ['maximize v1 + v2', 'v1 + v2 <= 10', 'v1 >= 5', 'v1 <= 4'];
    for (let i = 3; i <= 40; i++) l2.push(`v${i} >= 0`, `v${i} <= 1`);
    out.push({ id: 'b-L2-19', task: 'L2', family: 'infeasible-big', sheet: l2.join('\n'), expect: { status: 'infeasible' }, check: null });
  }

  const polySheets = [];
  const r1 = rng(4242);
  const boxes = [[-5, -3], [-2, 2], [0, 5], [-1, 1], [2, 6], [-8, -6], [1, 3], [-4, 0]];
  for (let i = 0; i < 14; i++) {
    const deg = 3 + Math.floor(r1() * 4);
    const cs = Array.from({ length: deg + 1 }, (_, k) => (k === deg ? 1 + Math.floor(r1() * 8) : Math.round(r1() * 12 - 4)));
    const box = boxes[Math.floor(r1() * boxes.length)], dir = r1() < 0.6 ? 'max' : 'min';
    polySheets.push({ cs, box, dir });
  }
  polySheets.unshift({ cs: [-2, -2, -3, -2, -3, 8, 1], box: [-5, -3], dir: 'max' });
  polySheets.unshift({ cs: [1, 1, 5, 2, 7, 8, 3], box: [-8, -6], dir: 'max' });
  polySheets.forEach(({ cs, box, dir }, i) => {
    const r = best1d(x => evalPoly(cs, x), box[0], box[1], dir);
    out.push({
      id: `b-N1-${String(i + 1).padStart(2, '0')}`, task: 'N1', family: 'boxed-poly',
      sheet: `${dir === 'max' ? 'maximize' : 'minimize'} ${poly(cs, 'x')}\nx between ${box[0]} and ${box[1]}`,
      expect: { status: 'optimal', f: r.f, argx: r.x }, check: null,
    });
  });
  [
    ['maximize x^3 - 3 * x * y + y^2', [[-2, 2], [-2, 2]], 'max', (x, y) => x ** 3 - 3 * x * y + y ** 2],
    ['minimize x^4 + y^4 - 4 * x * y', [[-3, 3], [-3, 3]], 'min', (x, y) => x ** 4 + y ** 4 - 4 * x * y],
    ['maximize x * y - x^2 * y^2 / 4 + x', [[0, 3], [0, 3]], 'max', (x, y) => x * y - x * x * y * y / 4 + x],
  ].forEach(([goal, box, dir, f], i) => {
    const r = best2d(f, box, dir);
    out.push({ id: `b-N1-${String(17 + i).padStart(2, '0')}`, task: 'N1', family: 'boxed-poly2', sheet: `${goal}\nx between ${box[0][0]} and ${box[0][1]}\ny between ${box[1][0]} and ${box[1][1]}`, expect: { status: 'optimal', f: r.f, tolF: 1e-5 }, check: null });
  });
  [
    ['minimize (x - 3)^4', 3, 0], ['minimize (x - 5)^6', 5, 0], ['minimize (x - 0.5)^4 + 1', 0.5, 1], ['maximize 10 - (x - 7)^4', 7, 10], ['minimize (x - 2)^2 * (x + 2)^2 + 3', null, 3],
  ].forEach(([goal, arg, f], i) => {
    out.push({ id: `b-N1-${String(20 + i).padStart(2, '0')}`, task: 'N1', family: 'clean-value', sheet: goal, expect: { status: 'optimal', f, argx: arg, tolF: 1e-6 }, check: null });
  });
  [[5000, 'y <= min(x, 5000)'], [40, 'y <= min(x, 40)'], [750, 'y <= min(2 * x, 750)']].forEach(([cap, rule], i) => {
    out.push({ id: `b-N1-${String(25 + i).padStart(2, '0')}`, task: 'N1', family: 'min-cap', sheet: `maximize y\n${rule}`, expect: { status: 'optimal', f: cap, tolF: 1e-6 }, check: null });
  });

  const n3 = [
    ['maximize floor(x) - x / 10', 0, 9.5, 'max', x => Math.floor(x) - x / 10, ints(0, 9.5), 1e-6],
    ['minimize exp(x) - 2 * x', -5, 5, 'min', x => Math.exp(x) - 2 * x, [], 1e-6],
    ['minimize x^4 - 3 * x^2 + x', -3, 3, 'min', x => x ** 4 - 3 * x ** 2 + x, [], 1e-6],
    ['maximize sin(x) + sin(3 * x)', 0, 6, 'max', x => Math.sin(x) + Math.sin(3 * x), [], 1e-6],
    ['minimize abs(x - 1) + abs(x + 2) * 0.5', -5, 5, 'min', x => Math.abs(x - 1) + Math.abs(x + 2) * 0.5, [1, -2], 1e-6],
    ['minimize x * sin(x)', 0, 10, 'min', x => x * Math.sin(x), [], 1e-6],
    ['minimize ceil(x) + x^2', -3, 3, 'min', x => Math.ceil(x) + x * x, ints(-3, 3), 1e-6],
    ['maximize min(x, 4 - x)', 0, 4, 'max', x => Math.min(x, 4 - x), [2], 1e-6],
    ['minimize max(x^2, 2 * x + 3)', -5, 5, 'min', x => Math.max(x * x, 2 * x + 3), [-1, 3], 1e-6],
    ['minimize (x^2 - 4)^2', -3, 3, 'min', x => (x * x - 4) ** 2, [-2, 2], 1e-6],
    ['minimize exp(x) + exp(-x)', -3, 3, 'min', x => Math.exp(x) + Math.exp(-x), [0], 1e-6],
    ['maximize ln(x) - x', 0.1, 5, 'max', x => Math.log(x) - x, [1], 1e-6],
    ['minimize x^2 + 1 / x', 0.2, 4, 'min', x => x * x + 1 / x, [], 1e-6],
    ['maximize sqrt(x) - x / 3', 0, 9, 'max', x => Math.sqrt(x) - x / 3, [2.25], 1e-6],
    ['minimize abs(sin(x)) * 2 - x / 5', 0, 10, 'min', x => Math.abs(Math.sin(x)) * 2 - x / 5, [], 1e-6],
    ['maximize round(x) - x^2 / 20', 0, 6, 'max', x => Math.round(x) - x * x / 20, ints(0, 6), 1e-6],
  ];
  n3.forEach(([goal, lo, hi, dir, f, extra, tol], i) => {
    const r = best1d(f, lo, hi, dir, extra);
    out.push({ id: `b-N3-${String(i + 1).padStart(2, '0')}`, task: 'N3', family: 'global-1d', sheet: `${goal}\nx between ${lo} and ${hi}`, expect: { status: 'optimal', f: r.f, tolF: tol }, check: null });
  });
  [
    ['minimize (x - 1)^2 + (y + 2)^2 + x * y', [[-4, 4], [-4, 4]], 'min', (x, y) => (x - 1) ** 2 + (y + 2) ** 2 + x * y],
    ['minimize x^2 * y - y^3 + x', [[-2, 2], [-2, 2]], 'min', (x, y) => x * x * y - y ** 3 + x],
  ].forEach(([goal, box, dir, f], i) => {
    const r = best2d(f, box, dir);
    out.push({ id: `b-N3-${String(17 + i).padStart(2, '0')}`, task: 'N3', family: 'global-2d', sheet: `${goal}\nx between ${box[0][0]} and ${box[0][1]}\ny between ${box[1][0]} and ${box[1][1]}`, expect: { status: 'optimal', f: r.f, tolF: 1e-5 }, check: null });
  });

  const unit = (id, sheet, name, value, family = 'unit-value') => out.push({ id, task: 'W4', family, sheet, expect: { status: 'any', values: { [name]: value } }, check: null });
  unit('b-W4-01', 'v = 10 m / 2 s', 'v', 5);
  unit('b-W4-02', 'a = 12 kg / 3 kg', 'a', 4);
  unit('b-W4-03', 'v = 60 km / 2 h', 'v', 60000 / 7200);
  unit('b-W4-04', 'd = 3 km + 200 m', 'd', 3200);
  unit('b-W4-05', 't = 2 h + 30 min', 't', 9000);
  unit('b-W4-06', 'm = 5 kg + 300 g', 'm', 5.3);
  unit('b-W4-07', 'd = 5 ft + 6 inch', 'd', 1.6764);
  unit('b-W4-08', 'w = 2 lb + 8 oz', 'w', 2 * 0.45359237 + 0.028349523125 * 8);
  unit('b-W4-09', 'v = (10 m) / (2 s)', 'v', 5, 'unit-paren');
  unit('b-W4-10', 'a = 3 * 4 m / 2 m', 'a', 6, 'unit-mixed');
  const keep = (id, sheet) => out.push({ id, task: 'W4', family: 'unit-keep', sheet, expect: { status: 'sameAsOriginal' }, check: null });
  keep('b-W4-11', 'n = 45 chairs');
  keep('b-W4-12', 'cost = 3 months * 20');
  keep('b-W4-13', 'p = 12 dozen');
  keep('b-W4-14', 'h = 8 hours * 5');
  keep('b-W4-15', 's = 4\nt = 3 s');
  keep('b-W4-16', 'm = 3\nd = 5 m');
  keep('b-W4-17', 'x = 5\ny = x kg');
  out.push({ id: 'b-W4-18', task: 'W4', family: 'unit-unknown', sheet: 'x = 3 km to xyz', expect: { status: 'any', code: 'E_UNIT_UNKNOWN' }, check: null });

  const days = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000;
  out.push({ id: 'b-W1-01', task: 'W1', family: 'date-invalid', sheet: 'd = 2026-02-30', expect: { status: 'any', code: 'E_DATE_INVALID' }, check: null });
  out.push({ id: 'b-W1-02', task: 'W1', family: 'date-invalid', sheet: 'd = 2025-02-29', expect: { status: 'any', code: 'E_DATE_INVALID' }, check: null });
  out.push({ id: 'b-W1-03', task: 'W1', family: 'date-valid', sheet: 'd = 2028-02-29', expect: { status: 'any', values: { d: days(2028, 2, 29) } }, check: null });
  out.push({ id: 'b-W1-04', task: 'W1', family: 'date-valid', sheet: 'd = 2026-12-31 + 1', expect: { status: 'any', values: { d: days(2027, 1, 1) } }, check: null });
  out.push({ id: 'b-W1-05', task: 'W1', family: 'date-diff', sheet: 'n = 2026-12-25 - 2026-12-18', expect: { status: 'any', values: { n: 7 } }, check: null });
  out.push({ id: 'b-W1-06', task: 'W1', family: 'date-keep', sheet: 'a = 2026\nb = a - 2 - 1', expect: { status: 'sameAsOriginal' }, check: null });
  out.push({ id: 'b-W1-07', task: 'W1', family: 'date-keep', sheet: 'k = 2026-13-01', expect: { status: 'sameAsOriginal' }, check: null });
  out.push({ id: 'b-W1-08', task: 'W1', family: 'date-keep', sheet: 'k = 10 - 2 - 1', expect: { status: 'sameAsOriginal' }, check: null });

  return out;
}
