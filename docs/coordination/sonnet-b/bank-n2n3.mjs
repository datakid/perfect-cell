import { pathToFileURL } from 'node:url';

const [origPath, headPath, only] = process.argv.slice(2);
const orig = await import(pathToFileURL(origPath).href);
const head = await import(pathToFileURL(headPath).href);

const PI = Math.PI;
const multiples = (step, offset, lo, hi) => {
  const out = [];
  for (let k = -200; k <= 200; k++) {
    const v = offset + k * step;
    if (v >= lo && v <= hi) out.push(v);
  }
  return out;
};
const bisect = (f, a, b) => {
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2;
    if (f(a) * f(m) <= 0) b = m; else a = m;
  }
  return (a + b) / 2;
};
const factors = k => Array.from({ length: k }, (_, i) => `(x - ${i + 1})`).join(' * ') + ' = 0';
const upTo = k => Array.from({ length: k }, (_, i) => [i + 1]);
const one = list => list.map(v => [v]);
const box = (rule, lo, hi) => `${rule}\nx between ${lo} and ${hi}`;
const box2 = (rules, lo, hi) => `${rules}\nx between ${lo} and ${hi}\ny between ${lo} and ${hi}`;

const roots = [
  [box('sin(x) = 0', -3, 3), one([0])],
  [box('sin(x) = 0', -7, 7), one(multiples(PI, 0, -7, 7))],
  [box('sin(x) = 0', -10, 10), one(multiples(PI, 0, -10, 10))],
  [box('sin(x) = 0', -20, 20), one(multiples(PI, 0, -20, 20))],
  [box('cos(x) = 0', 0, 30), one(multiples(PI, PI / 2, 0, 30))],
  [box('sin(x) = 0.5', 0, 20), one([...multiples(2 * PI, PI / 6, 0, 20), ...multiples(2 * PI, 5 * PI / 6, 0, 20)])],
  [box(factors(3), 0, 10), upTo(3)],
  [box(factors(6), 0, 10), upTo(6)],
  [box(factors(8), 0, 10), upTo(8)],
  [box('x^3 - 6 * x^2 + 11 * x - 6 = 0', 0, 10), upTo(3)],
  [box('cos(x) = x', 0, 1), one([bisect(x => Math.cos(x) - x, 0, 1)])],
  [box('exp(x) = 3 * x', 0, 3), one([bisect(x => Math.exp(x) - 3 * x, 0, 1), bisect(x => Math.exp(x) - 3 * x, 1, 3)])],
  [box('ln(x) = x - 2', 0.1, 10), one([bisect(x => Math.log(x) - x + 2, 0.1, 1), bisect(x => Math.log(x) - x + 2, 1, 10)])],
  [box('sqrt(x) = x / 2', 0, 10), one([0, 4])],
  [box('abs(x - 2) = 1', 0, 10), one([1, 3])],
  [box('abs(x) = 0', -1, 1), one([0])],
  [box('(x - 1)^2 = 0', 0, 5), one([1]), 1e-3],
  [box('(x - 2)^2 * (x + 1) = 0', -5, 5), one([-1, 2]), 1e-3],
  [box('(x - 1) * (x - 1.000001) = 0', 0, 2), one([1, 1.000001]), 1e-8],
  [box('x^2 = 25', -5, 5), one([-5, 5])],
  [box('x * sin(x) = 0', -4, 4), one([-PI, 0, PI]), 1e-3],
  [box('sin(1 / x) = 0', 0.1, 1), one([1 / PI, 1 / (2 * PI), 1 / (3 * PI)])],
  [box('x^2 = 2', -1000000, 1000000), one([-Math.SQRT2, Math.SQRT2])],
  [box('100000000 * x = 100000000', 0, 2), one([1])],
  [box('1 / x = 0', -1, 1), []],
  [box('x / abs(x) = 0', -1, 1), []],
  [box('floor(x) = 0.5', 0, 3), []],
  [box('tan(x) = 0', 1, 2), []],
  [box('exp(x) = 0', -30, 0), []],
  [box('x^2 + 1 = 0', -5, 5), []],
  [box('sin(x) = 2', -5, 5), []],
  [box2('x^2 + y^2 = 25\nx * y = 12', -10, 10), [[3, 4], [4, 3], [-3, -4], [-4, -3]]],
  [box2('x^2 + y^2 = 1\nx^2 + y^2 = 4', -3, 3), []],
  [box2('x^2 + y^2 = 2\nx * y = 1', -3, 3), [[1, 1], [-1, -1]], 1e-3],
  [box2('sin(x) + y = 0\ny * (y - 1) = 0', -4, 4), [[-PI, 0], [0, 0], [PI, 0], [-PI / 2, 1]]],
];

const line = (f, lo, hi, n) => {
  let best = Infinity, at = lo;
  for (let i = 0; i <= n; i++) {
    const x = lo + (hi - lo) * i / n, v = f(x);
    if (v < best) { best = v; at = x; }
  }
  let step = (hi - lo) / n;
  for (let i = 0; i < 80; i++, step /= 1.5) {
    for (const x of [at - step, at + step]) {
      const z = Math.min(hi, Math.max(lo, x)), v = f(z);
      if (v < best) { best = v; at = z; }
    }
  }
  return best;
};
const plane = (f, lo, hi) => {
  let best = Infinity, at = [lo, lo];
  for (let i = 0; i <= 1200; i++) {
    for (let j = 0; j <= 1200; j++) {
      const x = lo + (hi - lo) * i / 1200, y = lo + (hi - lo) * j / 1200, v = f(x, y);
      if (v < best) { best = v; at = [x, y]; }
    }
  }
  let step = (hi - lo) / 1200;
  for (let i = 0; i < 400; i++) {
    let moved = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const x = Math.min(hi, Math.max(lo, at[0] + dx * step)), y = Math.min(hi, Math.max(lo, at[1] + dy * step)), v = f(x, y);
      if (v < best) { best = v; at = [x, y]; moved = true; }
    }
    if (!moved) step /= 2;
  }
  return best;
};

const goals = [];
const g1 = (dir, text, lo, hi, f) => {
  const s = dir === 'maximize' ? -1 : 1;
  goals.push({ sheet: box(`${dir} ${text}`, lo, hi), lo, hi, best: s * line(x => s * f(x), lo, hi, 2000000) });
};
const g2 = (dir, text, lo, hi, f) => {
  const s = dir === 'maximize' ? -1 : 1;
  goals.push({ sheet: box2(`${dir} ${text}`, lo, hi), lo, hi, best: s * plane((x, y) => s * f(x, y), lo, hi) });
};
const { sin, cos, exp, sqrt, abs, floor, ceil, min, max, log } = Math;
g1('maximize', 'x * sin(x)', 0, 20, x => x * sin(x));
g1('minimize', 'x * sin(x)', 0, 20, x => x * sin(x));
g1('minimize', 'sin(x) + sin(10 * x / 3)', 2.7, 7.5, x => sin(x) + sin(10 * x / 3));
g1('maximize', 'x * sin(31 * x)', 0, 2, x => x * sin(31 * x));
g1('maximize', 'cos(20 * x) - (x - 2)^2', -5, 5, x => cos(20 * x) - (x - 2) ** 2);
g1('minimize', '(x - 1)^2 * (x - 4)^2 - 0.01 * x', -2, 7, x => (x - 1) ** 2 * (x - 4) ** 2 - 0.01 * x);
g1('maximize', 'floor(3 * x) - x', 0, 5, x => floor(3 * x) - x);
g1('minimize', 'ceil(x) + abs(x - 2.5)', -3, 6, x => ceil(x) + abs(x - 2.5));
g1('maximize', 'min(x, 4 - x) + max(0, x - 3.5)', 0, 10, x => min(x, 4 - x) + max(0, x - 3.5));
g1('minimize', 'sqrt(x) + (x - 3)^2', 0, 10, x => sqrt(x) + (x - 3) ** 2);
g1('maximize', 'ln(x) - x^2 / 8', 0.001, 10, x => log(x) - x * x / 8);
g1('minimize', '0 - exp(0 - 200 * (x - 1.2345)^2) - 0.9 * exp(0 - (x + 3)^2)', -8, 8, x => -exp(-200 * (x - 1.2345) ** 2) - 0.9 * exp(-((x + 3) ** 2)));
g1('minimize', 'x^4 - 8 * x^2 + 0.001 * x', -4, 4, x => x ** 4 - 8 * x * x + 0.001 * x);
g1('maximize', 'x^5 - 5 * x^3 + 4 * x', -2.5, 2.5, x => x ** 5 - 5 * x ** 3 + 4 * x);
g1('minimize', 'exp(x) - 2 * x', -30, 30, x => exp(x) - 2 * x);
g2('minimize', '(1 - x)^2 + 100 * (y - x^2)^2', -2, 2, (x, y) => (1 - x) ** 2 + 100 * (y - x * x) ** 2);
g2('minimize', '(x^2 + y - 11)^2 + (x + y^2 - 7)^2', -5, 5, (x, y) => (x * x + y - 11) ** 2 + (x + y * y - 7) ** 2);
g2('minimize', '4 * x^2 - 2.1 * x^4 + x^6 / 3 + x * y - 4 * y^2 + 4 * y^4', -2, 2, (x, y) => 4 * x * x - 2.1 * x ** 4 + x ** 6 / 3 + x * y - 4 * y * y + 4 * y ** 4);
g2('minimize', 'x^2 - 10 * cos(6.283185307179586 * x) + y^2 - 10 * cos(6.283185307179586 * y) + 20', -5, 5, (x, y) => x * x - 10 * cos(2 * PI * x) + y * y - 10 * cos(2 * PI * y) + 20);
g2('maximize', 'sin(3 * x) * cos(2 * y) + x / 10', -3, 3, (x, y) => sin(3 * x) * cos(2 * y) + x / 10);
g2('minimize', 'abs(x - y) + abs(x + y - 1) + 0.1 * x', -3, 3, (x, y) => abs(x - y) + abs(x + y - 1) + 0.1 * x);
for (const [text, lo, hi] of [['maximize 1 / (x - 3)^2', 0, 10], ['minimize 0 - 1 / abs(x - 2.0001)', 0, 5], ['maximize 1 / (x^2 - 2)', 0, 3], ['minimize ln(abs(x - 1.7))', 0, 4]]) {
  goals.push({ sheet: box(text, lo, hi), lo, hi, best: null });
}

const run = (engine, sheet) => {
  const t = performance.now();
  try {
    const M = engine.build(sheet), r = engine.solve(M);
    const names = M.unk.map(i => M.names[i]);
    const pts = [r.x, ...(r.alts || []).map(a => a.x)].map(v => {
      const at = Object.fromEntries(names.map((n, i) => [n, v[i]]));
      return 'y' in at ? [at.x, at.y] : [at.x];
    });
    const notes = (r.notes || []).map(n => n.text || String(n)).join(' / ');
    return { status: r.status, trust: r.trust ?? null, f: r.f, pts, notes, ms: performance.now() - t };
  } catch (e) {
    return { threw: String(e.message).slice(0, 80), pts: [], notes: '', ms: performance.now() - t };
  }
};

const proven = r => /^(exact|enclosed|proven)$/.test(r.trust || '');
const near = (a, b, tol) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol * (1 + Math.abs(b[i])));
const high = r => (proven(r) ? '-HIGH' : '');

const judgeRoots = (r, [, truth, tol = 1e-6]) => {
  if (r.threw) return 'THREW';
  if (!truth.length) return r.status === 'solved' ? 'FALSE-ROOT' + high(r) : 'PASS';
  if (r.status !== 'solved') return 'MISSED' + high(r);
  if (r.pts.some(p => !truth.some(t => near(p, t, tol)))) return 'BAD-POINT' + high(r);
  const covered = truth.filter(t => r.pts.some(p => near(p, t, tol))).length;
  if (covered < truth.length && !/incomplete|more|not all|other root|may be/i.test(r.notes)) return `SHORT${high(r)} ${covered}/${truth.length}`;
  return 'PASS';
};
const judgeGoal = (r, g) => {
  if (r.threw) return 'THREW';
  if (g.best === null) return r.status === 'unbounded' ? 'PASS' : 'NOT-UNBOUNDED' + high(r);
  if (r.status !== 'optimal') return 'WRONGSTATUS' + high(r);
  if (r.pts[0].some(v => v < g.lo - 1e-9 || v > g.hi + 1e-9)) return 'OUTSIDE' + high(r);
  return Math.abs(r.f - g.best) <= 2e-6 * (1 + Math.abs(g.best)) ? 'PASS' : 'MISS' + high(r);
};

const tally = {};
const all = [...roots.map((c, i) => ({ id: `b-N2-${String(i + 1).padStart(2, '0')}`, sheet: c[0], judge: r => judgeRoots(r, c), truth: c[1].length + ' roots' })),
  ...goals.map((g, i) => ({ id: `b-N3-${String(i + 101)}`, sheet: g.sheet, judge: r => judgeGoal(r, g), truth: String(g.best) }))];
for (const c of all) {
  if (only && !c.id.startsWith(only)) continue;
  const o = run(orig, c.sheet), h = run(head, c.sheet);
  const vo = c.judge(o), vh = c.judge(h);
  const slow = h.ms > Math.max(o.ms * 1.25, o.ms + 100);
  const task = c.id.slice(2, 4);
  tally[task] ??= { sheets: 0, origPass: 0, headPass: 0, headHigh: 0, slow: 0 };
  tally[task].sheets++;
  tally[task].origPass += vo === 'PASS';
  tally[task].headPass += vh === 'PASS';
  tally[task].headHigh += vh.includes('-HIGH');
  tally[task].slow += slow;
  if (vh !== 'PASS' || slow) {
    console.log(`${c.id} | orig ${vo} ${o.trust} ${Math.round(o.ms)}ms | head ${vh} ${h.trust} ${Math.round(h.ms)}ms${slow ? ' SLOW' : ''}`);
    console.log(`  ${c.sheet.replaceAll('\n', ' ; ')} | truth ${c.truth} | head ${h.status || h.threw} f=${h.f} pts=${h.pts.length}`);
  }
}
console.log(JSON.stringify(tally));
