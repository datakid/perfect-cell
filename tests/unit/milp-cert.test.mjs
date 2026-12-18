import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, examples } from '../../src/engine/index.js';
import { certify } from '../../src/engine/audit/certify.js';
import { exactProblem, proveWhole, solveExact, certificateOf } from '../../src/engine/solvers/lp/exact.js';
import { Q } from '../../src/engine/num/rational.js';
import { Budget } from '../../src/engine/budget.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CTX = { sheetClass: 'affine', completeSearch: true, crossChecked: true };

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wholeSheets() {
  const out = examples.map((e, i) => ['example' + i, e.t]);
  const parts = readFileSync(join(ROOT, 'tests/golden/sheets.txt'), 'utf8').split(/^=== (.*)\n/m);
  for (let i = 1; i < parts.length; i += 2) out.push(['golden:' + parts[i], parts[i + 1]]);
  for (const f of readdirSync(join(ROOT, 'tests/corpus'))) {
    if (!f.endsWith('.json') || f.startsWith('known')) continue;
    for (const c of JSON.parse(readFileSync(join(ROOT, 'tests/corpus', f), 'utf8'))) if (c.id && c.sheet) out.push([c.id, c.sheet]);
  }
  return out.filter(([, text]) => {
    const M = build(text);
    return M.err < 0 && M.ints.length > 0;
  });
}

function milpCase(text) {
  const M = build(text);
  const R = solve(M);
  const problem = exactProblem(M);
  const certificate = proveWhole(problem, M.ints, R.status === 'infeasible' ? null : Array.from(R.x), new Budget(3e7));
  return { M, R, problem, certificate, status: R.status, x: Array.from(R.x) };
}

const trustOf = (c, certificate = c.certificate, x = c.x, status = c.status) => certify(c.M, { status, x, resid: 0 }, certificate, CTX);
const clone = v => JSON.parse(JSON.stringify(v));
const accepted = (c, certificate, x, status) => trustOf(c, certificate, x, status) === 'exact';

const leafFor = (c, box) => {
  const edge = list => list.map(v => (v === null ? null : Q.from(v)));
  const lo = edge(box.lo ?? c.problem.lo.map(() => null));
  const hi = edge(box.hi ?? c.problem.hi.map(() => null));
  const here = { ...c.problem, lo, hi };
  const found = solveExact(here, new Budget(1e8));
  const show = list => list.map(v => (v === null ? null : Q.toString(v)));
  return { lo: show(lo), hi: show(hi), cert: certificateOf(here, found) };
};

const KNAP = 'x is whole\ny is whole\nx >= 0\ny >= 0\n3*x + 5*y <= 22\nprofit = 4*x + 7*y\nmaximize profit';
const WINDOW = 'x is whole\nx >= 0.5\nx <= 3.5\nminimize x';

test('milp: every whole-number example, golden and corpus sheet that is linear is proven exact, the others are named', () => {
  const rest = [];
  let exact = 0;
  for (const [id, text] of wholeSheets()) {
    const R = solve(build(text));
    if (R.trust === 'exact') exact++;
    else rest.push(id + ':' + R.trust);
  }
  eq(exact, 19, 'rest ' + rest.join(' '));
  eq(rest.sort(), ['adv-005:unproven', 'golden:det-wholecurve:unproven', 'golden:g3-whole:unproven']);
});

test('milp: hand sheets, feasible with no goal, infeasible, mixed with a continuous unknown, and equalities', () => {
  const at = text => {
    const R = solve(build(text));
    return [R.status, R.trust, Array.from(R.x)];
  };
  eq(at('x is whole\n2*x = 6'), ['solved', 'exact', [3]]);
  eq(at('x is whole\n2*x = 7').slice(0, 2), ['infeasible', 'exact']);
  eq(at(KNAP), ['optimal', 'exact', [4, 2]]);
  eq(at('x is whole\ny >= 0\nx + y <= 4.5\nx >= 0.5\nmaximize x + 2*y'), ['optimal', 'exact', [1, 3.5]]);
  eq(at('a is whole\nb is whole\n3*a + 2*b = 7\na >= 0\nb >= 0\nminimize a + b'), ['optimal', 'exact', [1, 2]]);
  eq(at('x is whole\nx >= 0.2\nx <= 0.8')[0], 'infeasible');
});

test('milp: the certificate has the contract shape, an exact incumbent and covering leaves', () => {
  const c = milpCase(KNAP);
  eq(c.certificate.kind, 'milp');
  eq(c.certificate.x, ['4', '2']);
  ok(c.certificate.leaves.length >= 3);
  for (const leaf of c.certificate.leaves) {
    eq(leaf.lo.length, 2);
    eq(leaf.hi.length, 2);
    ok(leaf.lo.concat(leaf.hi).every(v => v === null || /^-?\d+$/.test(v)));
    ok(['lp-optimal', 'lp-infeasible'].includes(leaf.cert.kind));
  }
  eq(trustOf(c), 'exact');
  const infeasible = milpCase('x is whole\n2*x = 7');
  eq(infeasible.certificate.x, null);
  ok(infeasible.certificate.leaves.every(l => l.cert.kind === 'lp-infeasible'));
});

test('milp: the checker refuses a certificate with a hole in the leaves, one leaf at a time', () => {
  const c = milpCase(KNAP);
  for (let i = 0; i < c.certificate.leaves.length; i++) {
    const cut = clone(c.certificate);
    cut.leaves.splice(i, 1);
    eq(accepted(c, cut), false, 'without leaf ' + i);
  }
  eq(accepted(c, { ...c.certificate, leaves: [] }), false);
  eq(accepted(c, { ...c.certificate, leaves: null }), false);
});

test('milp: the checker refuses a leaf whose box was widened or whose proof was changed', () => {
  const c = milpCase(KNAP);
  c.certificate.leaves.forEach((leaf, i) => {
    const proven = clone(c.certificate);
    const target = proven.leaves[i].cert;
    if (target.kind === 'lp-infeasible') {
      target.u = target.u.map((v, k) => (k === 0 ? v + '1' : v));
      eq(accepted(c, proven), false, 'changed proof of leaf ' + i);
    }
    const bounded = leaf.lo.filter(v => v !== null).length + leaf.hi.filter(v => v !== null).length;
    if (bounded === 1) {
      const widened = clone(c.certificate);
      widened.leaves[i].lo = widened.leaves[i].lo.map(() => null);
      widened.leaves[i].hi = widened.leaves[i].hi.map(() => null);
      eq(accepted(c, widened), false, 'widened leaf ' + i);
    }
  });
});

test('milp: bounds that are not whole numbers, are on other unknowns or have the wrong shape are refused', () => {
  const mixed = milpCase('x is whole\ny >= 0\nx + y <= 4.5\nx >= 0.5\nmaximize x + 2*y');
  eq(trustOf(mixed), 'exact');
  const onY = clone(mixed.certificate);
  onY.leaves[0].lo[1] = '0';
  eq(accepted(mixed, onY), false);
  const c = milpCase(KNAP);
  const fraction = clone(c.certificate);
  fraction.leaves[0].hi[0] = fraction.leaves[0].hi[0] === null ? '1/2' : '1/2';
  eq(accepted(c, fraction), false);
  for (const edit of [l => { l.lo = l.lo.slice(1); }, l => { l.hi = 'x'; }, l => { l.lo = null; }, l => { l.hi[0] = 7; }, l => { l.lo[0] = 'abc'; }]) {
    const bad = clone(c.certificate);
    edit(bad.leaves[0]);
    eq(accepted(c, bad), false, JSON.stringify(bad.leaves[0]).slice(0, 80));
  }
});

test('milp: a worse, fractional or infeasible incumbent is refused, and so is the wrong kind of claim for the status', () => {
  const c = milpCase(KNAP);
  eq(accepted(c, { ...c.certificate, x: ['3', '2'] }, [3, 2]), false);
  eq(accepted(c, { ...c.certificate, x: ['9/2', '2'] }, [4.5, 2]), false);
  eq(accepted(c, { ...c.certificate, x: ['0', '22/5'] }, [0, 4.4]), false);
  eq(accepted(c, { ...c.certificate, x: ['4', '3'] }, [4, 3]), false);
  eq(accepted(c, { ...c.certificate, x: null }), false);
  eq(accepted(c, c.certificate, c.x, 'infeasible'), false);
  eq(accepted(c, c.certificate, [4, 3]), false);
  const none = milpCase('x is whole\n2*x = 7');
  eq(trustOf(none), 'exact');
  eq(accepted(none, none.certificate, none.x, 'optimal'), false);
  eq(accepted(none, { ...none.certificate, x: ['1'] }), false);
});

test('milp: leaves of the wrong kind or shape are refused, never thrown on', () => {
  const c = milpCase(KNAP);
  const leaf = c.certificate.leaves[0];
  for (const bad of [null, {}, { lo: leaf.lo, hi: leaf.hi }, { cert: leaf.cert }, { lo: leaf.lo, hi: leaf.hi, cert: { kind: 'lp-unbounded', x: ['0', '0'], ray: ['1', '0'] } }, { lo: leaf.lo, hi: leaf.hi, cert: { kind: 'lp-feasible', x: ['0', '0'] } }, { lo: leaf.lo, hi: leaf.hi, cert: { kind: 'milp', x: null, leaves: [] } }]) {
    eq(accepted(c, { ...c.certificate, leaves: [bad, ...c.certificate.leaves.slice(1)] }), false, JSON.stringify(bad));
  }
  const optimalLeaf = c.certificate.leaves.find(l => l.cert.kind === 'lp-optimal');
  eq(accepted(c, { kind: 'milp', x: null, leaves: [optimalLeaf] }, c.x, 'infeasible'), false);
});

test('milp: a plain LP certificate is not a proof for a sheet with whole numbers, and a whole-number one is none for a sheet without', () => {
  const c = milpCase(KNAP);
  eq(accepted(c, { kind: 'lp-optimal', x: ['4', '2'], y: ['0', '0', '0'] }), false);
  const plain = build('x + y <= 4\nmaximize x + y');
  eq(certify(plain, { status: 'optimal', x: [4, 0], resid: 0 }, { kind: 'milp', x: ['4', '0'], leaves: [] }, CTX) === 'exact', false);
  eq(certify(plain, { status: 'optimal', x: [4, 0], resid: 0 }, { kind: 'lp-optimal', x: ['4', '0'], y: ['-1'] }, CTX), 'exact');
});

test('milp: leaf boxes have to cover every whole point, overlaps are fine and a gap of one point is not', () => {
  const c = milpCase(WINDOW);
  eq(c.certificate.x, ['1']);
  eq(trustOf(c), 'exact');
  const below = box => leafFor(c, { hi: [box] });
  const above = box => leafFor(c, { lo: [box] });
  const mixed = (a, b) => ({ ...c.certificate, leaves: [a, b] });
  eq(trustOf(c, mixed(below('0'), above('1'))), 'exact');
  eq(trustOf(c, mixed(above('1'), below('0'))), 'exact');
  eq(trustOf(c, { ...c.certificate, leaves: [below('0'), above('1'), above('1')] }), 'exact');
  eq(accepted(c, mixed(below('1'), above('1'))), false);
  eq(accepted(c, mixed(below('0'), above('2'))), false);
  eq(accepted(c, mixed(below('-1'), above('1'))), false);
  eq(accepted(c, mixed(above('2'), below('0'))), false);
  const top = milpCase('x is whole\nx >= 0.5\nx <= 3\nmaximize x');
  const wide = (lo, hi) => leafFor(top, { lo: [lo], hi: [hi] });
  eq(trustOf(top, { ...top.certificate, leaves: [leafFor(top, { hi: ['-1'] }), leafFor(top, { lo: ['0'] })] }), 'exact');
  eq(accepted(top, { ...top.certificate, leaves: [leafFor(top, { hi: ['-1'] }), leafFor(top, { lo: ['1'] })] }), false);
  eq(wide('1', '3').cert.kind, 'lp-optimal');
});

const knapsack = (n, seed) => {
  let s = seed;
  const r = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const v = Array.from({ length: n }, (_, i) => 'q' + i);
  const w = v.map(() => 5 + Math.floor(r() * 30));
  const val = v.map((_, i) => w[i] + Math.floor(r() * 7));
  const cap = Math.floor(w.reduce((a, b) => a + b, 0) * 1.1 / 2);
  return v.join(', ') + ' are whole\n' + v.map(x => x + ' between 0 and 3').join('\n') + '\n' + w.map((x, i) => x + '*' + v[i]).join(' + ') + ' <= ' + cap + '\nvalue = ' + val.map((x, i) => x + '*' + v[i]).join(' + ') + '\nmaximize value';
};

test('milp: knapsacks that cost a few hundred nodes to the float search are proven, and so is the one that costs 1787', () => {
  for (const [n, seed] of [[9, 4], [11, 2], [12, 5]]) {
    const R = solve(build(knapsack(n, seed)));
    eq([R.status, R.trust], ['optimal', 'exact'], n + ' ' + seed);
  }
  const parts = readFileSync(join(ROOT, 'tests/golden/sheets.txt'), 'utf8').split(/^=== (.*)\n/m);
  const text = parts[parts.indexOf('det-knapsack') + 1];
  const R = solve(build(text));
  eq([R.status, R.trust], ['optimal', 'exact']);
  eq(R.nodes, 1787);
  eq(R.notes.some(n => n.code === 'N_EXACT_BITS' || n.code === 'N_EXACT_LIMIT'), false);
});

test('milp: unbounded or out-of-budget relaxations give no certificate instead of an error', () => {
  const M = build('x is whole\ny is whole\nx - y >= 0\nmaximize x');
  eq(proveWhole(exactProblem(M), M.ints, null, new Budget(1e7)), null);
  const small = build(KNAP);
  eq(proveWhole(exactProblem(small), small.ints, [4, 2], new Budget(10)), null);
});

test('milp: 150 random small whole-number programs agree with brute force on status and value, and every proof is accepted', () => {
  const r = rng(6143);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let optimal = 0;
  let infeasible = 0;
  for (let i = 0; i < 300 && optimal + infeasible < 150; i++) {
    const n = int(2, 3);
    const names = ['x', 'y', 'z'].slice(0, n);
    const rules = [];
    for (let k = int(1, 3); k > 0; k--) rules.push({ a: names.map(() => int(-3, 5)), op: ['<=', '>='][int(0, 1)], b: int(-4, 14) });
    const goal = names.map(() => int(-4, 6));
    const dir = r() < 0.5 ? 'maximize' : 'minimize';
    const text = [names.join(', ') + ' are whole', ...names.map(nm => nm + ' between 0 and 5'), ...rules.map(u => u.a.map((v, j) => (v < 0 ? '- ' + -v : '+ ' + v) + '*' + names[j]).join(' ').replace(/^\+ /, '') + ' ' + u.op + ' ' + u.b), 'goal = ' + goal.map((v, j) => (v < 0 ? '- ' + -v : '+ ' + v) + '*' + names[j]).join(' ').replace(/^\+ /, ''), dir + ' goal'].join('\n');
    let best = null;
    const walk = (k, point) => {
      if (k === n) {
        if (rules.every(u => { const t = u.a.reduce((s, v, j) => s + v * point[j], 0); return u.op === '<=' ? t <= u.b : t >= u.b; })) {
          const value = goal.reduce((s, v, j) => s + v * point[j], 0) * (dir === 'maximize' ? -1 : 1);
          if (best === null || value < best) best = value;
        }
        return;
      }
      for (let v = 0; v <= 5; v++) walk(k + 1, [...point, v]);
    };
    walk(0, []);
    const M = build(text);
    if (M.err >= 0) continue;
    const R = solve(M);
    if (best === null) {
      infeasible++;
      eq(R.status, 'infeasible', text);
    } else {
      optimal++;
      eq(R.status, 'optimal', text);
      eq(Math.round(Math.abs(R.f) * 1e6) / 1e6, Math.abs(dir === 'maximize' ? -best : best), text);
    }
    eq(R.trust, 'exact', text);
  }
  ok(optimal >= 80 && infeasible >= 15, optimal + ' optimal, ' + infeasible + ' infeasible');
});

