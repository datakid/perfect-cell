import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, examples } from '../../src/engine/index.js';
import { certify } from '../../src/engine/audit/certify.js';
import { exactProblem, milpCertificate, solveExact, certificateOf } from '../../src/engine/solvers/lp/exact.js';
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
  const certificate = milpCertificate(problem, M.ints, R.status === 'infeasible' ? null : Array.from(R.x), new Budget(3e7));
  return { M, R, problem, certificate, status: R.status, x: Array.from(R.x) };
}

const trustOf = (c, certificate = c.certificate, x = c.x, status = c.status) => certify(c.M, { status, x, resid: 0 }, certificate, CTX);
const clone = v => JSON.parse(JSON.stringify(v));

const leafFor = (c, bounds) => {
  const extra = bounds.map(b => ({ a: Array.from({ length: c.problem.n }, (_, k) => Q.from(k === b.var ? 1 : 0)), op: b.side === 'lo' ? '>=' : '<=', b: Q.from(b.value) }));
  const here = { ...c.problem, rows: [...c.problem.rows, ...extra] };
  return { bounds, cert: certificateOf(here, solveExact(here, new Budget(1e8))) };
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
  eq(exact, 16, 'rest ' + rest.join(' '));
  eq(rest.sort(), ['adv-005:unproven', 'golden:det-knapsack:verified', 'golden:det-wholecurve:unproven', 'golden:g3-whole:unproven']);
});

test('milp: hand sheets, feasible with no goal, infeasible, mixed with a continuous unknown, and equalities', () => {
  const at = text => {
    const R = solve(build(text));
    return [R.status, R.trust, Array.from(R.x)];
  };
  eq(at('x is whole\n2*x = 6'), ['solved', 'exact', [3]]);
  eq(at('x is whole\n2*x = 7')[0].concat(at('x is whole\n2*x = 7')[1]), 'infeasibleexact');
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
    ok(leaf.bounds.length >= 1);
    for (const b of leaf.bounds) ok(['lo', 'hi'].includes(b.side) && Number.isInteger(b.var) && /^-?\d+$/.test(b.value));
    ok(['lp-optimal', 'lp-infeasible'].includes(leaf.cert.kind));
  }
  eq(trustOf(c), 'exact');
  const infeasible = milpCase('x is whole\n2*x = 7');
  eq(infeasible.certificate.x, null);
  ok(infeasible.certificate.leaves.every(l => l.cert.kind === 'lp-infeasible'));
  const free = milpCase('x is whole\n2*x = 6');
  eq(free.certificate.leaves, []);
});

test('milp: the checker refuses a certificate with a hole in the leaves, one leaf at a time', () => {
  const c = milpCase(KNAP);
  for (let i = 0; i < c.certificate.leaves.length; i++) {
    const cut = clone(c.certificate);
    cut.leaves.splice(i, 1);
    eq(trustOf(c, cut) === 'exact', false, 'without leaf ' + i);
  }
  eq(trustOf(c, { ...c.certificate, leaves: [] }) === 'exact', false);
  eq(trustOf(c, { ...c.certificate, leaves: null }) === 'exact', false);
});

test('milp: the checker refuses a leaf whose box was widened, whose proof was changed, or whose bounds are not on a whole number', () => {
  const c = milpCase(KNAP);
  c.certificate.leaves.forEach((leaf, i) => {
    const widened = clone(c.certificate);
    widened.leaves[i].bounds = widened.leaves[i].bounds.slice(1);
    const widenedTrust = trustOf(c, widened) === 'exact';
    const proven = clone(c.certificate);
    const target = proven.leaves[i].cert;
    if (target.kind === 'lp-optimal') target.y = target.y.map((v, k) => (k === 0 ? v + '1' : v));
    else target.u = target.u.map((v, k) => (k === 0 ? v + '1' : v));
    eq(trustOf(c, proven) === 'exact', false, 'changed proof of leaf ' + i);
    if (leaf.bounds.length === 1) eq(widenedTrust, false, 'widened leaf ' + i);
  });
  const stray = clone(c.certificate);
  stray.leaves[0].bounds[0].var = 99;
  eq(trustOf(c, stray) === 'exact', false);
  const text = clone(c.certificate);
  text.leaves[0].bounds[0].value = 'abc';
  eq(trustOf(c, text) === 'exact', false);
  const side = clone(c.certificate);
  side.leaves[0].bounds[0].side = 'mid';
  eq(trustOf(c, side) === 'exact', false);
});

test('milp: the checker refuses a bound on an unknown that is not a whole number', () => {
  const c = milpCase('x is whole\ny >= 0\nx + y <= 4.5\nx >= 0.5\nmaximize x + 2*y');
  eq(trustOf(c), 'exact');
  const bad = clone(c.certificate);
  bad.leaves[0].bounds[0].var = 1;
  eq(trustOf(c, bad) === 'exact', false);
});

test('milp: a worse, fractional or infeasible incumbent is refused, and so is the wrong kind of claim for the status', () => {
  const c = milpCase(KNAP);
  eq(trustOf(c, { ...c.certificate, x: ['3', '2'] }, [3, 2]) === 'exact', false);
  eq(trustOf(c, { ...c.certificate, x: ['9/2', '2'] }, [4.5, 2]) === 'exact', false);
  eq(trustOf(c, { ...c.certificate, x: ['0', '22/5'] }, [0, 4.4]) === 'exact', false);
  eq(trustOf(c, { ...c.certificate, x: ['4', '3'] }, [4, 3]) === 'exact', false);
  eq(trustOf(c, { ...c.certificate, x: null }) === 'exact', false);
  eq(trustOf(c, c.certificate, c.x, 'infeasible') === 'exact', false);
  eq(trustOf(c, c.certificate, [4, 3]) === 'exact', false);
  const none = milpCase('x is whole\n2*x = 7');
  eq(trustOf(none), 'exact');
  eq(trustOf(none, none.certificate, none.x, 'optimal') === 'exact', false);
  eq(trustOf(none, { ...none.certificate, x: ['1'] }) === 'exact', false);
});

test('milp: leaves of the wrong shape or kind are refused, never thrown on', () => {
  const c = milpCase(KNAP);
  const leaf = c.certificate.leaves[0];
  for (const bad of [null, {}, { cert: leaf.cert }, { bounds: 'x', cert: leaf.cert }, { bounds: [null], cert: leaf.cert }, { bounds: leaf.bounds }, { bounds: leaf.bounds, cert: { kind: 'lp-unbounded', x: ['0', '0'], ray: ['1', '0'] } }, { bounds: leaf.bounds, cert: { kind: 'lp-feasible', x: ['0', '0'] } }, { bounds: leaf.bounds, cert: { kind: 'milp', x: null, leaves: [] } }]) {
    eq(trustOf(c, { ...c.certificate, leaves: [bad, ...c.certificate.leaves.slice(1)] }) === 'exact', false, JSON.stringify(bad));
  }
  const optimalLeaf = c.certificate.leaves.find(l => l.cert.kind === 'lp-optimal');
  eq(trustOf(c, { kind: 'milp', x: null, leaves: [optimalLeaf] }, c.x, 'infeasible') === 'exact', false);
  const free = build('x + y <= 4');
  eq(certify(free, { status: 'solved', x: [4, 0], resid: 0 }, { kind: 'milp', x: ['4', '0'], leaves: [] }, CTX), 'exact');
});

test('milp: a plain LP certificate is not a proof for a sheet with whole numbers, and a whole-number one is none for a sheet without', () => {
  const c = milpCase(KNAP);
  eq(trustOf(c, { kind: 'lp-optimal', x: ['4', '2'], y: ['0', '0', '0'] }) === 'exact', false);
  const plain = build('x + y <= 4\nmaximize x + y');
  eq(certify(plain, { status: 'optimal', x: [4, 0], resid: 0 }, { kind: 'milp', x: ['4', '0'], leaves: [] }, CTX) === 'exact', false);
  eq(certify(plain, { status: 'optimal', x: [4, 0], resid: 0 }, { kind: 'lp-optimal', x: ['4', '0'], y: ['-1'] }, CTX), 'exact');
});

test('milp: the window sheet, a certificate written by hand with a gap, an overlap and fractional bounds', () => {
  const c = milpCase(WINDOW);
  eq(c.certificate.x, ['1']);
  eq(trustOf(c), 'exact');
  const [hi, lo] = [c.certificate.leaves.find(l => l.bounds[0].side === 'hi'), c.certificate.leaves.find(l => l.bounds[0].side === 'lo')];
  ok(hi && lo);
  const overlap = clone(c.certificate);
  overlap.leaves.push(clone(lo));
  eq(trustOf(c, overlap), 'exact');
  const fractional = clone(c.certificate);
  fractional.leaves.forEach(l => l.bounds.forEach(b => { if (b.side === 'hi') b.value = '0'; }));
  eq(trustOf(c, fractional), 'exact');
  const gap = clone(c.certificate);
  gap.leaves.forEach(l => l.bounds.forEach(b => { if (b.side === 'lo') b.value = '2'; }));
  eq(trustOf(c, gap) === 'exact', false);
});

test('milp: several bounds on one unknown count as the tightest one, and fractional bounds are rounded inwards', () => {
  const c = milpCase(WINDOW);
  const low = c.certificate.leaves.find(l => l.bounds[0].side === 'lo');
  const high = c.certificate.leaves.find(l => l.bounds[0].side === 'hi');
  const mixed = (a, b) => ({ ...c.certificate, leaves: [a, b] });
  eq(trustOf(c, mixed(high, low)), 'exact');
  eq(trustOf(c, mixed(low, high)), 'exact');
  eq(trustOf(c, mixed(leafFor(c, [{ var: 0, side: 'hi', value: '0' }]), leafFor(c, [{ var: 0, side: 'lo', value: '2' }]))) === 'exact', false);
  eq(trustOf(c, mixed(high, leafFor(c, [{ var: 0, side: 'lo', value: '5' }, { var: 0, side: 'lo', value: '1' }]))) === 'exact', false);
  eq(trustOf(c, mixed(leafFor(c, [{ var: 0, side: 'hi', value: '-3' }, { var: 0, side: 'hi', value: '0' }]), low)) === 'exact', false);
  eq(trustOf(c, mixed(leafFor(c, [{ var: 0, side: 'hi', value: '0' }, { var: 0, side: 'hi', value: '-3' }]), low)) === 'exact', false);
  eq(trustOf(c, mixed(leafFor(c, [{ var: 0, side: 'hi', value: '-1/2' }]), low)) === 'exact', false);
  eq(trustOf(c, mixed(leafFor(c, [{ var: 0, side: 'hi', value: '1/2' }]), low)) === 'exact', false);
  const top = milpCase('x is whole\nx >= 0.5\nx <= 3\nmaximize x');
  const below = leafFor(top, [{ var: 0, side: 'hi', value: '-1' }]);
  eq(trustOf(top, { ...top.certificate, leaves: [below, leafFor(top, [{ var: 0, side: 'lo', value: '1/2' }])] }) === 'exact', false);
  eq(trustOf(top, { ...top.certificate, leaves: [below, leafFor(top, [{ var: 0, side: 'lo', value: '0' }])] }), 'exact');
  eq(trustOf(top, { ...top.certificate, leaves: [leafFor(top, [{ var: 0, side: 'hi', value: '0' }]), leafFor(top, [{ var: 0, side: 'lo', value: '1' }])] }), 'exact');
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

test('milp: knapsacks that cost a few hundred nodes to the float search are still proven, with fewer exact leaves', () => {
  for (const [n, seed] of [[9, 4], [11, 1], [12, 11]]) {
    const R = solve(build(knapsack(n, seed)));
    eq([R.status, R.trust], ['optimal', 'exact'], n + ' ' + seed);
    ok(R.nodes > 300, 'legacy nodes ' + R.nodes);
  }
});

test('milp: a search too large for the exact check stops and leaves the float answer verified', () => {
  const parts = readFileSync(join(ROOT, 'tests/golden/sheets.txt'), 'utf8').split(/^=== (.*)\n/m);
  const text = parts[parts.indexOf('det-knapsack') + 1];
  const c = milpCase(text);
  eq(c.certificate, null);
  const R = solve(build(text));
  eq([R.status, R.trust], ['optimal', 'verified']);
  eq(R.notes.some(n => n.code === 'N_EXACT_BITS'), false);
});

test('milp: unbounded or out-of-budget relaxations give no certificate instead of an error', () => {
  const M = build('x is whole\ny is whole\nx - y >= 0\nmaximize x');
  const problem = exactProblem(M);
  eq(milpCertificate(problem, M.ints, null, new Budget(1e7)), null);
  const small = build(KNAP);
  eq(milpCertificate(exactProblem(small), small.ints, [4, 2], new Budget(10)), null);
});

test('milp: a sheet without a goal is proven by its first whole point, and a start that is off by float noise is honoured', () => {
  const free = build('x is whole\n2*x = 6');
  eq(milpCertificate(exactProblem(free), free.ints, null, new Budget(1e7)), { kind: 'milp', x: ['3'], leaves: [] });
  const tie = build('x is whole\ny is whole\nx + y = 4\nx >= 0\ny >= 0\nminimize x + y');
  eq(milpCertificate(exactProblem(tie), tie.ints, [1.0000000001, 2.9999999999], new Budget(1e7)).x, ['1', '3']);
  eq(milpCertificate(exactProblem(tie), tie.ints, [2.0000000001, 1.9999999999], new Budget(1e7)).x, ['2', '2']);
});
