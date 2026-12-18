import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const rng = seed => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const COEFS = [2, 1, 4, 6, 8, 12, -4, -2, 10];
const quarter = v => String(v / 4);
const term = (c, n) => (Math.abs(c) === 4 ? '' : quarter(Math.abs(c)) + ' ') + n;
const expr = (cs, names) =>
  cs.map((c, i) => (c > 0 ? '+ ' : '- ') + term(c, names[i])).join(' ').replace(/^\+ /, '').replace(/^- /, '-');
const proven = t => t === 'exact' || t === 'verified' || /^proven/.test(t || '') || /enclosed/.test(t || '');

function sheets(count, seed) {
  const rand = rng(seed);
  const pick = a => a[Math.floor(rand() * a.length)];
  const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const out = [];
  for (let i = 0; i < count; i++) {
    const n = pick([1, 2, 2, 3]);
    const names = ['x', 'y', 'z'].slice(0, n);
    const kind = pick(['whole', 'whole', 'sets', 'mixed']);
    const dom = names.map(() => {
      if (kind === 'whole' || (kind === 'mixed' && rand() < 0.5)) {
        const lo = pick([0, -3, -5]);
        return { range: [lo, lo + pick([6, 8, 10])] };
      }
      const vals = new Set();
      const want = pick([3, 4]);
      while (vals.size < want) vals.add(int(-6, 11));
      return { set: [...vals].sort((a, b) => a - b) };
    });
    const rows = Array.from({ length: int(1, 3) }, () => ({
      cs: names.map(() => pick(COEFS)),
      op: pick(['<', '>', '<=', '>=', '<', '>']),
      rhs: Math.round((4 * int(-8, 14)) / pick([1, 2, 4]))
    }));
    const goal = pick(['maximize', 'minimize', null]);
    const ocs = names.map(() => pick([4, 8, -4, 12, 2, -8]));
    const lines = [];
    if (goal) lines.push(goal + ' ' + expr(ocs, names));
    for (const r of rows) lines.push(expr(r.cs, names) + ' ' + r.op + ' ' + quarter(r.rhs));
    const wholes = [];
    names.forEach((nm, k) => {
      if (dom[k].range) {
        lines.push(`${nm} between ${dom[k].range[0]} and ${dom[k].range[1]}`);
        wholes.push(nm);
      } else lines.push(`${nm} in {${dom[k].set.join(', ')}}`);
    });
    if (wholes.length) lines.push(wholes.join(', ') + (wholes.length > 1 ? ' are whole' : ' is whole'));
    out.push({ text: lines.join('\n'), names, dom, rows, goal, ocs });
  }
  return out;
}

function enumerate({ names, dom, rows, goal, ocs }) {
  const axes = dom.map(d => (d.range ? Array.from({ length: d.range[1] - d.range[0] + 1 }, (_, k) => d.range[0] + k) : d.set));
  const holds = p =>
    rows.every(r => {
      const v = r.cs.reduce((s, c, k) => s + c * p[k], 0);
      return r.op === '<' ? v < r.rhs : r.op === '>' ? v > r.rhs : r.op === '<=' ? v <= r.rhs : v >= r.rhs;
    });
  let feasible = false;
  let best = null;
  const walk = (k, p) => {
    if (k === names.length) {
      if (!holds(p)) return;
      feasible = true;
      if (goal) {
        const v = ocs.reduce((s, c, j) => s + c * p[j], 0) / 4;
        if (best === null || (goal === 'maximize' ? v > best : v < best)) best = v;
      }
      return;
    }
    for (const v of axes[k]) {
      p[k] = v;
      walk(k + 1, p);
    }
  };
  walk(0, []);
  return { feasible, best, holds };
}

function verdict(sheet) {
  const { feasible, best, holds } = enumerate(sheet);
  const M = build(sheet.text);
  const r = solve(M);
  if (!proven(r.trust)) return '';
  if (r.status === 'infeasible') return feasible ? 'says no solution, but one exists' : '';
  if (r.status === 'unbounded') return 'says unbounded on a bounded sheet';
  if (!feasible) return 'answers a sheet with no solution';
  const p = sheet.names.map((nm, k) => {
    const v = r.x[M.names.indexOf(nm)];
    const near = sheet.dom[k].range ? [Math.round(v)] : sheet.dom[k].set;
    const hit = near.find(c => Math.abs(c - v) < 1e-9);
    return hit === undefined ? v : hit;
  });
  const shown = sheet.names.map((nm, k) => nm + '=' + p[k]).join(' ');
  if (!holds(p)) return 'breaks a rule: ' + shown;
  if (sheet.goal && r.f != null && Math.abs(r.f - best) > 1e-6 * (1 + Math.abs(best))) return 'goal ' + r.f + ', true best ' + best;
  return '';
}

const solved = text => {
  const M = build(text);
  const r = solve(M);
  return { x: r.x[M.names.indexOf('x')], status: r.status, trust: r.trust };
};

test('a set with a strict rule gives the nearest member strictly inside', () => {
  const r = solved('maximize x\nx < 3\nx in {1, 3, 7}');
  eq(r.x, 1);
});

test('whole numbers with a scaled strict rule give the nearest whole number strictly inside', () => {
  eq(solved('minimize x\nx / 2 > 1.5\nx is whole').x, 4);
  eq(solved('minimize x\ny = x / 2\ny > 1.5\nx is whole').x, 4);
  eq(solved('maximize x\n1.5 x < 1.5\n-0.5 x > 1\nx between -5 and 3\nx is whole').x, -3);
});

test('no proven answer on 300 whole-number and set sheets breaks a rule or misses the true optimum', () => {
  const bad = [];
  for (const sheet of sheets(300, 777)) {
    const why = verdict(sheet);
    if (why) bad.push(why + ' | ' + JSON.stringify(sheet.text));
  }
  eq(bad.length, 0, bad.slice(0, 3).join('\n'));
});

test('the same holds for a second seed of 300 sheets', () => {
  const bad = [];
  for (const sheet of sheets(300, 4242)) {
    const why = verdict(sheet);
    if (why) bad.push(why + ' | ' + JSON.stringify(sheet.text));
  }
  eq(bad.length, 0, bad.slice(0, 3).join('\n'));
});
