import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] ?? process.cwd());
const verbose = process.argv.includes('--all');
const eng = await import(pathToFileURL(path.join(root, 'src/engine/index.js')).href);
const E = eng.PerfectCell || eng.default || eng;

const rng = seed => () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const rand = rng(777);
const pick = a => a[Math.floor(rand() * a.length)];
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const q = v => String(v / 4);
const term = (c, n) => (Math.abs(c) === 4 ? '' : q(Math.abs(c)) + ' ') + n;
const expr = (cs, names) => cs.map((c, i) => (c > 0 ? '+ ' : '- ') + term(c, names[i])).join(' ').replace(/^\+ /, '').replace(/^- /, '-');
const COEFS = [2, 1, 4, 6, 8, 12, -4, -2, 10];

const high = t => t === 'exact' || t === 'verified' || /^proven/.test(t || '') || /enclosed/.test(t || '');
const wrong = [];
let sheets = 0;
for (let i = 0; i < 300; i++) {
  const n = pick([1, 2, 2, 3]);
  const names = ['x', 'y', 'z'].slice(0, n);
  const kind = pick(['whole', 'whole', 'sets', 'mixed']);
  const dom = names.map(() => {
    if (kind === 'whole' || (kind === 'mixed' && rand() < 0.5)) { const lo = pick([0, -3, -5]); return { range: [lo, lo + pick([6, 8, 10])] }; }
    const vals = new Set();
    const want = pick([3, 4]);
    while (vals.size < want) vals.add(int(-6, 11));
    return { set: [...vals].sort((a, b) => a - b) };
  });
  const rows = Array.from({ length: int(1, 3) }, () => ({
    cs: names.map(() => pick(COEFS)), op: pick(['<', '>', '<=', '>=', '<', '>']),
    rhs: Math.round(4 * int(-8, 14) / pick([1, 2, 4])),
  }));
  const goal = pick(['maximize', 'minimize', null]);
  const ocs = names.map(() => pick([4, 8, -4, 12, 2, -8]));
  const lines = [];
  if (goal) lines.push(goal + ' ' + expr(ocs, names));
  for (const r of rows) lines.push(expr(r.cs, names) + ' ' + r.op + ' ' + q(r.rhs));
  const wholes = [];
  names.forEach((nm, k) => {
    if (dom[k].range) { lines.push(`${nm} between ${dom[k].range[0]} and ${dom[k].range[1]}`); wholes.push(nm); } else lines.push(`${nm} in {${dom[k].set.join(', ')}}`);
  });
  if (wholes.length) lines.push(wholes.join(', ') + (wholes.length > 1 ? ' are whole' : ' is whole'));
  const sheet = lines.join('\n');

  const axes = dom.map(d => d.range ? Array.from({ length: d.range[1] - d.range[0] + 1 }, (_, k) => d.range[0] + k) : d.set);
  const ok = p => rows.every(r => {
    const v = r.cs.reduce((s, c, k) => s + c * p[k], 0);
    return r.op === '<' ? v < r.rhs : r.op === '>' ? v > r.rhs : r.op === '<=' ? v <= r.rhs : v >= r.rhs;
  });
  let feasible = false, best = null;
  const walk = (k, p) => {
    if (k === n) {
      if (!ok(p)) return;
      feasible = true;
      if (goal) { const v = ocs.reduce((s, c, j) => s + c * p[j], 0) / 4; if (best === null || (goal === 'maximize' ? v > best : v < best)) best = v; }
      return;
    }
    for (const v of axes[k]) { p[k] = v; walk(k + 1, p); }
  };
  walk(0, []);

  let r, M;
  try { M = E.build(sheet); r = E.solve(M); } catch (e) { wrong.push({ sheet, why: 'threw ' + e.message, high: true }); continue; }
  sheets++;
  const st = r.status, hi = high(r.trust);
  let why = '';
  if (st === 'infeasible') { if (feasible) why = 'says no solution, but one exists'; }
  else if (st === 'unbounded') why = 'says unbounded on a bounded sheet';
  else if (!feasible) why = 'answers a sheet with no solution';
  else {
    const raw = names.map(nm => r.x[M.names.indexOf(nm)]);
    const p = raw.map((v, k) => {
      const near = dom[k].range ? [Math.round(v)] : dom[k].set;
      const hit = near.find(c => Math.abs(c - v) < 1e-9);
      return hit === undefined ? v : hit;
    });
    const inDom = p.every((v, k) => dom[k].range ? Number.isInteger(v) && v >= dom[k].range[0] && v <= dom[k].range[1] : dom[k].set.includes(v));
    if (!inDom) why = 'answer outside its domain: ' + names.map((nm, k) => nm + '=' + p[k]).join(' ');
    else if (!ok(p)) why = 'answer breaks a rule: ' + names.map((nm, k) => nm + '=' + p[k]).join(' ');
    else if (goal && r.f != null && Math.abs(r.f - best) > 1e-6 * (1 + Math.abs(best))) why = 'goal ' + r.f + ', true best ' + best;
  }
  if (why) wrong.push({ sheet, why, high: hi, label: st + ' ' + r.trust });
}
const wh = wrong.filter(w => w.high), wu = wrong.filter(w => !w.high);
for (const w of (verbose ? wrong : wh).slice(0, verbose ? 99 : 4)) console.log('WRONG ' + JSON.stringify(w.sheet) + '\n   ' + w.label + ': ' + w.why);
console.log('FUZZ sheets=' + sheets + ' wrong-high=' + wh.length + ' wrong-unproven=' + wu.length);
process.exit(wh.length ? 1 : 0);
