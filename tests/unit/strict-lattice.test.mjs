import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const run = text => { const M = build(text); return { M, R: solve(M) }; };
const diag = M => M.diagnostics.map(d => d.code);
const xs = R => Array.from(R.x).map(v => +v.toPrecision(10));

test('the answer is the nearest lattice point strictly inside, never a limit, on sets and whole numbers', () => {
  for (const [text, x] of [
    ['x in {1, 3, 7}\nx < 3\nmaximize x', 1],
    ['x in {2, 4, 6}\nx > 2\nx < 6\nminimize x', 4],
    ['x is whole\nx / 2 > 1.5\nminimize x', 4],
    ['x is whole\ny = x / 2\ny > 1.5\nminimize x', 4],
    ['x in {1, 3, 7}\nmaximize x\nx < 7', 3],
    ['maximize 3 x\n1.5 x < 1.5\n-0.5 x > 1\nx between -5 and 3\nx is whole', -3],
    ['x in {0.5, 1.5, 2.5}\nx < 1.5\nmaximize x', 0.5],
    ['x in {0.5, 1.5, 2.5}\nx > 1.5\nminimize x', 2.5],
    ['x in {-4, -1, 6}\nx > -4\nx < 6\nmaximize x', -1]
  ]) {
    const { M, R } = run(text);
    eq([R.status, R.trust, R.attained, R.x[0]], ['optimal', 'exact', true, x], text);
    ok(diag(M).includes('I_STRICT_INTEGER'), text);
    eq(R.notes.some(n => n.code === 'N_STRICT_APPROACHED'), false, text);
  }
});

test('rules over scaled and derived expressions are tightened on the lattice', () => {
  const derived = run('x is whole\ny = 3 * x - 1\ny < 8\nmaximize x');
  eq([derived.R.x[0], derived.R.attained], [2, true]);
  const two = run('x, y are whole\nx between -4 and 4\ny between -4 and 4\n2.5 * x + 3 * y < 2.5\nmaximize x + y');
  const [px, py] = xs(two.R);
  ok(2.5 * px + 3 * py < 2.5, px + ',' + py);
  eq(two.R.attained, true);
  const equalised = run('x is whole\ny - x / 2 = 1\ny < 3.2\nmaximize x');
  eq([equalised.R.status, equalised.R.x[0], equalised.R.attained], ['optimal', 4, true]);
  const chained = run('x is whole\ny - x / 2 = 1\nz - y = 0.25\nz < 3.2\nmaximize x');
  eq([chained.R.x[0], chained.R.attained], [3, true]);
});

test('a strict rule that still has a free continuous unknown is not tightened and keeps the L1 behaviour', () => {
  for (const text of ['x is whole\nx + y < 3\nmaximize x + y', 'x is whole\ny + z = x\ny < 2\nmaximize y', 'x is whole\nx / 2 + y > 1.5\nminimize x + y']) {
    const { M, R } = run(text);
    ok(diag(M).includes('I_STRICT_AS_NONSTRICT'), text);
    ok(!diag(M).includes('I_STRICT_INTEGER'), text);
    ok(R.status === 'optimal' || R.status === 'unbounded' || R.status === 'infeasible', text + ' ' + R.status);
  }
  ok(build('3 > 2.5').diagnostics.some(d => d.code === 'I_STRICT_AS_NONSTRICT'));
  ok(build('x is whole\n3 > 2.5\nx > 1').diagnostics.some(d => d.code === 'I_STRICT_AS_NONSTRICT'));
  const bounded = run('x is whole\nx + y < 3\ny >= 0\ny <= 1\nmaximize x + y');
  eq([bounded.R.status, bounded.R.attained], ['optimal', false]);
});

test('the rows of a lattice answer all show their tick, and an empty lattice is impossible', () => {
  for (const text of ['x in {1, 3, 7}\nx < 3\nmaximize x', 'x is whole\ny = x / 2\ny > 1.5\nminimize x']) {
    const { M, R } = run(text);
    const ticks = lineViews(M, R).filter(v => v.cons).flatMap(v => v.cons.map(c => c.ok));
    ok(ticks.length > 0 && ticks.every(Boolean), text + ' ' + ticks.join());
  }
  for (const text of ['x in {1, 3, 7}\nx > 7\nmaximize x', 'x is whole\nx > 2\nx < 3\nminimize x', 'x in {2, 4}\nx > 2\nx < 4\nminimize x', 'x is whole\nx / 2 > 1.5\nx / 2 < 2\nmaximize x']) {
    const { R } = run(text);
    eq(R.status, 'infeasible', text);
  }
});

test('three hundred whole-number and set sheets with strict rules match exact enumeration', () => {
  let s = 20240;
  const rnd = n => (s = (s * 16807) % 2147483647) % n;
  const q = v => v / 4;
  const COEFS = [2, 1, 4, 6, 8, 12, -4, -2, 10];
  const OPS = ['<', '>', '<=', '>=', '<', '>'];
  let checked = 0, empty = 0;
  for (let round = 0; round < 300; round++) {
    const n = [1, 2, 2, 3][rnd(4)];
    const names = ['x', 'y', 'z'].slice(0, n);
    const kind = ['whole', 'whole', 'sets', 'mixed'][rnd(4)];
    const dom = names.map(() => {
      if (kind === 'whole' || (kind === 'mixed' && rnd(2))) { const lo = [0, -3, -5][rnd(3)]; return { range: [lo, lo + [6, 8, 10][rnd(3)]] }; }
      const vals = new Set();
      const want = 3 + rnd(2);
      while (vals.size < want) vals.add(rnd(18) - 6);
      return { set: [...vals].sort((a, b) => a - b) };
    });
    const rows = Array.from({ length: 1 + rnd(3) }, () => ({ cs: names.map(() => COEFS[rnd(COEFS.length)]), op: OPS[rnd(6)], rhs: Math.round(4 * (rnd(23) - 8) / [1, 2, 4][rnd(3)]) }));
    const goal = ['maximize', 'minimize', null][rnd(3)];
    const ocs = names.map(() => [4, 8, -4, 12, 2, -8][rnd(6)]);
    const term = (c, nm) => (Math.abs(c) === 4 ? '' : q(Math.abs(c)) + ' ') + nm;
    const expr = (cs, nm) => cs.map((c, i) => (c > 0 ? '+ ' : '- ') + term(c, nm[i])).join(' ').replace(/^\+ /, '').replace(/^- /, '-');
    const lines = [];
    if (goal) lines.push(goal + ' ' + expr(ocs, names));
    for (const r of rows) lines.push(expr(r.cs, names) + ' ' + r.op + ' ' + q(r.rhs));
    const wholes = [];
    names.forEach((nm, k) => { if (dom[k].range) { lines.push(nm + ' between ' + dom[k].range[0] + ' and ' + dom[k].range[1]); wholes.push(nm); } else lines.push(nm + ' in {' + dom[k].set.join(', ') + '}'); });
    if (wholes.length) lines.push(wholes.join(', ') + (wholes.length > 1 ? ' are whole' : ' is whole'));
    const sheet = lines.join('\n');
    const axes = dom.map(d => (d.range ? Array.from({ length: d.range[1] - d.range[0] + 1 }, (_, k) => d.range[0] + k) : d.set));
    const fits = p => rows.every(r => { const v = r.cs.reduce((a, c, k) => a + c * p[k], 0); return r.op === '<' ? v < r.rhs : r.op === '>' ? v > r.rhs : r.op === '<=' ? v <= r.rhs : v >= r.rhs; });
    let feasible = false, best = null;
    const walk = (k, p) => {
      if (k === n) { if (!fits(p)) return; feasible = true; if (goal) { const v = ocs.reduce((a, c, j) => a + c * p[j], 0) / 4; if (best === null || (goal === 'maximize' ? v > best : v < best)) best = v; } return; }
      for (const v of axes[k]) { p[k] = v; walk(k + 1, p); }
    };
    walk(0, []);
    const { M, R } = run(sheet);
    checked++;
    if (!feasible) { empty++; eq(R.status, 'infeasible', sheet); continue; }
    ok(R.status === 'solved' || R.status === 'optimal', sheet + ' -> ' + R.status);
    const p = names.map((nm, k) => { const v = R.x[M.names.indexOf(nm)]; const near = dom[k].range ? [Math.round(v)] : dom[k].set; const hit = near.find(c => Math.abs(c - v) < 1e-9); return hit === undefined ? v : hit; });
    ok(p.every((v, k) => (dom[k].range ? Number.isInteger(v) && v >= dom[k].range[0] && v <= dom[k].range[1] : dom[k].set.includes(v))), sheet + ' domain ' + p);
    ok(fits(p), sheet + ' breaks a rule at ' + p);
    if (goal) ok(Math.abs(R.f - best) <= 1e-6 * (1 + Math.abs(best)), sheet + ' goal ' + R.f + ' against ' + best);
    eq(R.attained, true, sheet);
    ok(lineViews(M, R).filter(v => v.cons).every(v => v.cons.every(c => c.ok)), sheet + ' a row shows a cross');
  }
  ok(checked === 300 && empty > 20, checked + ' checked, ' + empty + ' impossible');
});

test('three hundred sheets with a continuous unknown fixed by an equality over the whole numbers match exact enumeration', () => {
  let s = 777;
  const rnd = n => (s = (s * 16807) % 2147483647) % n;
  const DEN = [1, 2, 4, 5];
  const q = (n, d) => (Number.isInteger(n / d) ? String(n / d) : String(n / d));
  let empty = 0;
  for (let round = 0; round < 300; round++) {
    const two = rnd(2) === 1;
    const [ca, da] = [rnd(9) - 4, DEN[rnd(4)]];
    const [cb, db] = [rnd(9) - 4, DEN[rnd(4)]];
    const [off, doff] = [rnd(9) - 4, DEN[rnd(4)]];
    const rules = Array.from({ length: 1 + rnd(2) }, () => ({ op: ['<', '>', '<=', '>='][rnd(4)], rhs: (rnd(41) - 20) / DEN[rnd(4)] }));
    const goal = ['maximize', 'minimize'][rnd(2)];
    const [ga, gb] = [rnd(5) - 2 || 1, rnd(5) - 2];
    const lines = [goal + ' ' + ga + ' * x' + (two ? ' + ' + gb + ' * z' : ''), 'y - ' + ca + ' * x / ' + da + (two ? ' - ' + cb + ' * z / ' + db : '') + ' = ' + off + ' / ' + doff];
    for (const r of rules) lines.push('y ' + r.op + ' ' + r.rhs);
    lines.push('x between -4 and 4', 'x is whole');
    if (two) lines.push('z between -3 and 3', 'z is whole');
    const sheet = lines.join('\n');
    const fits = yv => rules.every(r => (r.op === '<' ? yv < r.rhs : r.op === '>' ? yv > r.rhs : r.op === '<=' ? yv <= r.rhs : yv >= r.rhs));
    let best = null, feasible = false;
    for (let x = -4; x <= 4; x++) for (let z = two ? -3 : 0; z <= (two ? 3 : 0); z++) {
      const yv = off / doff + ca * x / da + (two ? cb * z / db : 0);
      if (!fits(yv + 1e-12 * 0)) continue;
      feasible = true;
      const v = ga * x + (two ? gb * z : 0);
      if (best === null || (goal === 'maximize' ? v > best : v < best)) best = v;
    }
    const { M, R } = run(sheet);
    if (!feasible) { empty++; eq(R.status, 'infeasible', sheet); continue; }
    eq(R.status, 'optimal', sheet);
    ok(Math.abs(R.f - best) < 1e-9, sheet + ' goal ' + R.f + ' against ' + best);
    eq(R.attained, true, sheet);
    ok(lineViews(M, R).filter(v => v.cons).every(v => v.cons.every(c => c.ok)), sheet + ' a row shows a cross');
  }
  ok(empty > 20, empty + ' impossible');
});

test('equalities with coefficients and chains of them are eliminated before the rule is tightened', () => {
  const up = run('x is whole\nx between -6 and 6\n2*y - x = 1\nw - 3*y = 0.5\nv - w/3 = 0.25\nv < 1.9\nmaximize x');
  eq([up.R.status, up.R.x[0], up.R.attained], ['optimal', 1, true]);
  const down = run('x is whole\nx between -6 and 6\n2*y - x = 1\nw - 3*y = 0.5\nv - w/3 = 0.25\nv > -0.4\nminimize x');
  eq([down.R.status, down.R.x[0], down.R.attained], ['optimal', -2, true]);
  const scaled = run('x is whole\nx between -9 and 9\n2*y - x = 1\ny < 3.2\nmaximize x');
  eq([scaled.R.x[0], scaled.R.attained], [5, true]);
  const outer = run('x is whole\nx between -9 and 9\nw - 3*y = 0.5\n2*y - x = 1\nv - w/3 = 0.25\nv < 1.9\nmaximize x');
  eq([outer.R.x[0], outer.R.attained], [1, true]);
});
