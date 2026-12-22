const [root, family, count = '300', seed0 = '5'] = process.argv.slice(2);
const { build } = await import(root + '/src/engine/model/build.js');
const { solve } = await import(root + '/src/engine/solve.js');
let seed = +seed0;
const rnd = k => { seed = (seed * 48271) % 2147483647; return seed % k; };
const pick = a => a[rnd(a.length)];
const gold = (f, lo, hi) => {
  const r = (Math.sqrt(5) - 1) / 2;
  let a = lo, b = hi, c = b - r * (b - a), d = a + r * (b - a), fc = f(c), fd = f(d);
  for (let i = 0; i < 90; i++) {
    if (fc <= fd) { b = d; d = c; fd = fc; c = b - r * (b - a); fc = f(c); }
    else { a = c; c = d; fc = fd; d = a + r * (b - a); fd = f(d); }
  }
  return Math.min(fc, fd, f(lo), f(hi));
};
const SPAN = 30000;
const n = v => (v < 0 ? '(0 - ' + -v + ')' : String(v));

function convexTerm(v) {
  const c = pick([0, 1, 5, 40, 600, 6000]), w = pick([1, 3, 0.01, 0.0001, 100]);
  return pick([
    () => ({ text: `${w} * (${v} - ${c}) ^ 4`, f: t => w * (t - c) ** 4 }),
    () => ({ text: `${w} * (${v} - ${c}) ^ 2`, f: t => w * (t - c) ** 2 }),
    () => ({ text: `${w} * sqrt(1 + (${v} - ${c}) ^ 2)`, f: t => w * Math.sqrt(1 + (t - c) ** 2) }),
    () => ({ text: `exp((${v} - ${pick([0, 1, 5])}) / ${pick([1, 4])}) + exp((${pick([0, 2, 9])} - ${v}) / 3)`, f: null }),
    () => ({ text: `${w} * ${v}`, f: t => w * t })
  ])();
}
const evaluator = text => {
  const js = text.replace(/\^/g, '**').replace(/\b(exp|ln|sqrt|abs|max|min)\(/g, (m, g) => 'Math.' + (g === 'ln' ? 'log' : g) + '(');
  return new Function('x', 'y', 'return ' + js + ';');
};

const families = {
  rules() {
    const a = convexTerm('x'), b = convexTerm('y');
    const goal = a.text + ' + ' + b.text;
    const f = evaluator(goal);
    const p = pick([1, 1, 2, 3]), c = pick([-50, -1, 0, 1, 10, 700]);
    const kind = pick(['ge', 'ge', 'eq', 'le', 'two']);
    const rules = { ge: [`x + ${p} * y >= ${n(c)}`], eq: [`x + ${p} * y = ${n(c)}`], le: [`x + ${p} * y <= ${n(c)}`], two: [`x + y >= ${n(c)}`, `x - y <= ${n(pick([0, 3, 100]))}`] }[kind];
    const at = x => {
      let lo = -SPAN, hi = SPAN;
      if (kind === 'ge') lo = Math.max(lo, (c - x) / p);
      if (kind === 'le') hi = Math.min(hi, (c - x) / p);
      if (kind === 'eq') return f(x, (c - x) / p);
      if (kind === 'two') lo = Math.max(lo, c - x, x - +rules[1].split('<= ')[1].replace('(0 - ', '-').replace(')', ''));
      return lo > hi ? Infinity : gold(y => f(x, y), lo, hi);
    };
    return { sheet: 'minimize ' + goal + '\n' + rules.join('\n'), truth: () => gold(at, -SPAN, SPAN), value: (x, y) => f(x, y), feasible: (x, y) => kind === 'eq' ? Math.abs(x + p * y - c) < 1e-5 : true };
  },
  curve() {
    const atom = () => {
      const c = pick([1, 2, 5]), d = pick([0, 1, 3, -2]);
      return pick([`(x - ${n(d)}) ^ 2`, `(x - ${n(d)}) ^ 3`, `(x - ${n(d)}) ^ 4`, `abs(x - ${n(d)})`, `exp(x / ${c})`, `exp((0 - x) / ${c})`, `${c} / x`, `${c} / (x + ${c})`, `${c} / (x - 20)`, `x ^ 0.5`, `x ^ 1.5`, `x ^ (0 - 1)`, `x ^ (0 - 0.5)`, `sqrt(x)`, `sqrt(1 + (x - ${n(d)}) ^ 2)`, `sqrt(x ^ 2 + (x - ${c}) ^ 2)`, `sqrt((x - 3) ^ 2 + 2 * x ^ 2 + ${c})`, `ln(x)`, `x * x`, `x`, `max(x, ${c} - x)`, `min(x, ${c})`, `(x ^ 2 - 4) ^ 2`, `(0 - 1) / x`, `exp(0 - x ^ 2)`, `sqrt(abs(x - ${c}))`]);
    };
    const term = () => pick([atom, atom, () => `${pick([2, 5, 20])} * ${atom()}`, () => `(0 - ${atom()})`, () => `${atom()} / ${pick([2, 7])}`, () => `(${atom()}) ^ 2`, () => `sqrt(${atom()})`, () => `exp(${atom()} / 9)`])();
    const goal = Array.from({ length: 1 + rnd(3) }, term).join(' + ');
    const lo = pick([0.1, 0.5, 1]), open = rnd(2) === 0, hi = open ? SPAN : pick([4, 9, 15]);
    const f = evaluator(goal);
    const max = rnd(4) === 0;
    const g = x => { const v = f(x); return Number.isFinite(v) ? (max ? -v : v) : Infinity; };
    const truth = () => {
      let best = Infinity, at = lo;
      const N = 20000;
      for (let i = 0; i <= N; i++) { const x = lo + (hi - lo) * i / N, v = g(x); if (v < best) { best = v; at = x; } }
      return Math.min(best, gold(g, Math.max(lo, at - (hi - lo) / N), Math.min(hi, at + (hi - lo) / N)));
    };
    return { sheet: (max ? 'maximize ' : 'minimize ') + goal + `\nx >= ${lo}` + (open ? '' : `\nx <= ${hi}`), truth, value: x => g(x), feasible: () => true };
  },
  coupled() {
    const c = pick([0, 1, 40, 600, 6000]), d = pick([0, 3, 50]), a = pick([1, 2, 6]), w = pick([1, 0.01, 0.0001, 100]);
    const joint = pick([`${w} * (x + ${a} * y - ${c}) ^ 4 + (x - y) ^ 2`, `${w} * (x - y - ${d}) ^ 4 + (x + y - ${c}) ^ 4`, `(x + y - ${c}) ^ 2 + ${w} * (x - ${d}) ^ 4`, `exp((x - y) / 4) + exp((y - x) / 4) + ${w} * (x + y - ${c}) ^ 4`, `sqrt(1 + (x - ${c}) ^ 2 + (y - ${d}) ^ 2) + ${w} * (x - y) ^ 2`, `abs(x - ${c}) + ${w} * (y - x) ^ 4`, `max(x, ${c}) + ${w} * (x - ${d}) ^ 2 + (y - x) ^ 4`]);
    const off = pick([0, 0, 1000, 1000000]);
    const defs = rnd(3) === 0;
    const f = evaluator(joint);
    const at = x => gold(y => f(x, y), -SPAN, SPAN);
    const goal = defs ? 'q' : joint + (off ? ' + ' + off : '');
    return { sheet: 'minimize ' + goal + (defs ? '\nq = ' + joint + (off ? ' + ' + off : '') : ''), truth: () => gold(at, -SPAN, SPAN), value: (x, y) => f(x, y), feasible: () => true };
  },
  bounds() {
    const k = 1 + rnd(3);
    const parts = Array.from({ length: k }, (_, i) => {
      const v = 'x' + i;
      if (rnd(3) === 0) { const a = pick([1, 5, 900, 700000]), b = pick([1, 10, 1000]); return { text: `${a} / ${v} + ${v} / ${b}`, f: t => a / t + t / b, rule: `${v} >= 0.1`, lo: 0.1, hi: 1e6 }; }
      const t = convexTerm(v);
      const g = evaluator(t.text.replace(new RegExp('\\b' + v + '\\b', 'g'), 'x'));
      const bounded = rnd(2);
      return { text: t.text, f: g, rule: bounded ? `${v} >= 0\n${v} <= 8000` : '', lo: bounded ? 0 : -SPAN, hi: bounded ? 8000 : SPAN };
    });
    return { sheet: 'minimize ' + parts.map(p => p.text).join(' + ') + '\n' + parts.map(p => p.rule).filter(Boolean).join('\n'), truth: () => parts.reduce((s, p) => s + gold(p.f, p.lo, p.hi), 0), value: (...x) => parts.reduce((s, p, i) => s + p.f(x[i]), 0), feasible: () => true };
  }
};

let verified = 0, wrong = 0, total = 0, errors = 0;
const shown = [], labels = {};
const start = Date.now();
for (let i = 0; i < +count && Date.now() - start < 250000; i++) {
  const s = families[family]();
  total++;
  let r;
  try { r = solve(build(s.sheet)); } catch (e) { errors++; continue; }
  if (r.status !== 'optimal' || r.trust === 'unproven') continue;
  verified++;
  labels[r.trust] = (labels[r.trust] || 0) + 1;
  const x = Array.from(r.x);
  const got = s.value(...x), best = s.truth();
  const short = got - best;
  if (Number.isFinite(best) && short > 1e-4 * (1 + Math.abs(best))) {
    wrong++;
    shown.push({ trust: r.trust, sheet: s.sheet, at: x.map(v => +v.toPrecision(6)), got: +got.toPrecision(6), best: +best.toPrecision(6) });
  }
}
shown.sort((a, b) => a.sheet.length - b.sheet.length);
console.log(JSON.stringify({ family, root: root.split('/').pop(), total, proven: verified, labels, wrong, errors }));
for (const w of shown.slice(0, 4)) console.log(JSON.stringify(w));
