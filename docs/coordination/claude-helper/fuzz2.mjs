import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] ?? '.');
const count = Number(process.argv.find(a => a.startsWith('--n='))?.slice(4) ?? 400);
const seed0 = Number(process.argv.find(a => a.startsWith('--seed='))?.slice(7) ?? 4242);
const verbose = process.argv.includes('--all');
const eng = await import(pathToFileURL(path.join(root, 'src/engine/index.js')).href);
const E = eng.PerfectCell || eng.default || eng;
const legacy = await import(pathToFileURL(path.join(root, 'tests/oracle/legacy.js')).href);

const rng = seed => () => {
  seed |= 0; seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const rand = rng(seed0);
const pick = a => a[Math.floor(rand() * a.length)];
const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const OPS = ['<', '>', '<=', '>=', '<', '>', '='];

const fmt = (v, D) => {
  if (D === 10) return String(v / 10);
  return v + ' / ' + D;
};
const lin = (cs, names, D) => cs.map((c, i) => c === 0 ? null : (c < 0 ? '- ' : '+ ') + (Math.abs(c) === D && D === 10 ? '' : D === 10 ? fmt(Math.abs(c), D) + ' ' : Math.abs(c) + ' ') + names[i] + (D === 10 ? '' : ' / ' + D)).filter(Boolean).join(' ').replace(/^\+ /, '').replace(/^- /, '-');

const holds = (op, l, r) => op === '<' ? l < r : op === '>' ? l > r : op === '<=' ? l <= r : op === '>=' ? l >= r : l === r;

const gen = () => {
  const kind = pick(['dec', 'third', 'twoside', 'wide', 'eqstrict']);
  const n = kind === 'wide' ? int(4, 6) : pick([1, 2, 2, 3]);
  const names = ['x', 'y', 'z', 'u', 'v', 'w'].slice(0, n);
  const D = kind === 'dec' ? 10 : kind === 'third' ? 3 : 4;
  const range = kind === 'wide' ? [0, 2] : [pick([-4, -2, 0]), pick([3, 5, 6])];
  const doms = names.map(() => Math.random() < 0 ? null : range);
  const rows = Array.from({ length: kind === 'wide' ? int(2, 4) : int(1, 3) }, () => {
    let cs = names.map(() => int(-9, 9));
    while (cs.every(c => c === 0)) cs = names.map(() => int(-9, 9));
    const op = kind === 'eqstrict' ? pick(['<', '>', '=']) : pick(OPS);
    const rhs = int(-30, 40);
    let two = kind === 'twoside' ? names.map(() => int(-4, 4)) : null;
    while (two && two.every(t => t === 0)) two = names.map(() => int(-4, 4));
    const k = two ? int(-12, 12) : 0;
    return { cs, op, rhs, two, k };
  });
  const goal = pick(['maximize', 'minimize']);
  const ocs = names.map(() => pick([1, 2, 3, -1, -2, 5, -4]));
  const lines = [goal + ' ' + ocs.map((c, i) => (c < 0 ? '- ' : '+ ') + (Math.abs(c) === 1 ? '' : Math.abs(c) + ' ') + names[i]).join(' ').replace(/^\+ /, '').replace(/^- /, '-')];
  for (const r of rows) {
    if (r.two) {
      const diff = r.cs.map((c, i) => c - r.two[i] * D);
      lines.push(lin(r.cs, names, D) + ' ' + r.op + ' ' + lin(r.two.map(t => t * D), names, D) + (r.rhs < 0 ? ' - ' : ' + ') + fmt(Math.abs(r.rhs), D));
    } else lines.push(lin(r.cs, names, D) + ' ' + r.op + ' ' + fmt(r.rhs, D));
  }
  for (const nm of names) lines.push(nm + ' between ' + range[0] + ' and ' + range[1]);
  lines.push(names.join(', ') + (n > 1 ? ' are whole' : ' is whole'));
  const scaled = rows.map(r => ({ w: r.two ? r.cs.map((c, i) => c - r.two[i] * D) : r.cs, op: r.op, rhs: r.rhs }));
  return { sheet: lines.join('\n'), names, goal, ocs, scaled, range };
};

const solveRef = g => {
  const { names, scaled, ocs, goal, range } = g;
  const n = names.length;
  let feasible = false, best = null;
  const p = new Array(n).fill(0);
  const walk = k => {
    if (k === n) {
      if (!scaled.every(r => holds(r.op, r.w.reduce((s, c, i) => s + c * p[i], 0), r.rhs))) return;
      feasible = true;
      const v = ocs.reduce((s, c, i) => s + c * p[i], 0);
      if (best === null || (goal === 'maximize' ? v > best : v < best)) best = v;
      return;
    }
    for (let v = range[0]; v <= range[1]; v++) { p[k] = v; walk(k + 1); }
  };
  walk(0);
  return { feasible, best };
};

const judge = (g, ref, st, xs, f) => {
  const n = g.names.length;
  if (st === 'infeasible') return ref.feasible ? 'says none, one exists' : '';
  if (st === 'unbounded') return 'unbounded on a box';
  if (!ref.feasible) return 'answers a sheet with no solution';
  const p = xs.map(v => Math.round(v));
  if (xs.some((v, i) => Math.abs(v - p[i]) > 1e-9)) return 'not whole: ' + xs.join(',');
  if (p.some(v => v < g.range[0] || v > g.range[1])) return 'outside box';
  const bad = g.scaled.filter(r => !holds(r.op, r.w.reduce((s, c, i) => s + c * p[i], 0), r.rhs));
  if (bad.length) {
    const tight = bad.every(r => (r.op === '<' || r.op === '>') && r.w.reduce((s, c, i) => s + c * p[i], 0) === r.rhs);
    return (tight ? 'breaks a rule (tight strict): ' : 'breaks a rule (other): ') + g.names.map((nm, i) => nm + '=' + p[i]).join(' ');
  }
  const v = g.ocs.reduce((s, c, i) => s + c * p[i], 0);
  if (v !== ref.best) return 'goal ' + v + ', best ' + ref.best;
  return '';
};

const high = t => t === 'exact' || t === 'verified' || /^proven/.test(t || '') || /enclosed/.test(t || '');
let skipped = 0, sheets = 0, badBuild = 0, badBuildHigh = 0, badOrig = 0, worse = 0;
const out = [];
for (let i = 0; i < count; i++) {
  const g = gen();
  const ref = solveRef(g);
  sheets++;
  let mine = '', label = '', orig = '';
  try {
    const M = E.build(g.sheet);
    const r = E.solve(M);
    label = r.status + ' ' + r.trust;
    if ((r.diagnostics || []).some(d => /^E_/.test(d.code))) { skipped++; continue; }
    mine = judge(g, ref, r.status, g.names.map(nm => r.x ? r.x[M.names.indexOf(nm)] : NaN), r.f);
  } catch (e) { mine = 'threw ' + e.message; label = 'threw'; }
  try {
    const M = legacy.build(g.sheet);
    const r = legacy.solve(M);
    orig = judge(g, ref, r.status, g.names.map(nm => r.x ? r.x[M.names.indexOf(nm)] : NaN), r.f);
  } catch (e) { orig = 'threw ' + e.message; }
  if (mine) badBuild++;
  if (mine && high(label.split(' ')[1])) badBuildHigh++;
  if (orig) badOrig++;
  if (mine && !orig) worse++;
  if (mine) out.push({ sheet: g.sheet, label, mine, orig });
}
for (const o of out.slice(0, verbose ? 999 : 6)) console.log('SHEET ' + JSON.stringify(o.sheet) + '\n  build [' + o.label + ']: ' + o.mine + '\n  original: ' + (o.orig || 'correct'));
console.log('FUZZ2 sheets=' + sheets + ' build-wrong=' + badBuild + ' build-wrong-high=' + badBuildHigh + ' original-wrong=' + badOrig + ' worse-than-original=' + worse + ' skipped-bad-syntax=' + skipped);
process.exit(badBuildHigh ? 1 : 0);
