import { test, eq, ok } from '../lib/t.mjs';
import * as oracle from '../oracle/legacy.js';
import * as engine from '../../src/engine/index.js';
import { snapshotSheet, legacyAsV2, v2Normal, isNumericMethod } from '../../tools/snapshot.mjs';
import { canonical } from '../../tools/check.mjs';
import { environment, evaluate } from '../../src/engine/audit/evaluate.js';
import { residual } from '../../src/engine/audit/residual.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ['x', 'y', 'z', 'a', 'b', 'price', 'pi', 'e', 'Units'];
const NUMS = ['0', '1', '2', '3', '10', '4.5', '.5', '100', '1e3', '0.25'];
const RELS = ['<=', '>=', '=', '<', '>', '==', '=<', '=>', 'is at least', 'is at most', 'equals', 'is more than'];

const pick = (r, a) => a[Math.floor(r() * a.length)];

function expr(r, d) {
  if (d <= 0 || r() < 0.3) return r() < 0.45 ? pick(r, NUMS) : pick(r, NAMES);
  const k = r();
  if (k < 0.5) return expr(r, d - 1) + ' ' + pick(r, ['+', '-', '*', '/', '^']) + ' ' + expr(r, d - 1);
  if (k < 0.6) return '(' + expr(r, d - 1) + ')';
  if (k < 0.7) return pick(r, ['sqrt', 'abs', 'exp', 'min', 'max']) + '(' + expr(r, d - 1) + (r() < 0.2 ? ', ' + expr(r, d - 1) : '') + ')';
  if (k < 0.8) return pick(r, NUMS) + ' ' + pick(r, NAMES);
  if (k < 0.88) return expr(r, d - 1) + ' squared';
  if (k < 0.94) return expr(r, d - 1) + '%';
  return '-' + expr(r, d - 1);
}

function line(r) {
  const k = r();
  if (k < 0.2) return pick(r, NAMES) + ' = ' + expr(r, 2);
  if (k < 0.4) return expr(r, 2) + ' ' + pick(r, RELS) + ' ' + expr(r, 2);
  if (k < 0.47) return pick(r, NAMES) + ' = ?' + (r() < 0.5 ? ' ' + pick(r, NUMS) : '');
  if (k < 0.55) return pick(r, ['maximize', 'minimize', 'max', 'make']) + ' ' + expr(r, 2) + (r() < 0.3 ? ' by changing ' + pick(r, NAMES) : '') + (r() < 0.1 ? ' >= ' + pick(r, NUMS) : '');
  if (k < 0.6) return pick(r, ['integer', 'whole']) + ' ' + pick(r, NAMES) + (r() < 0.5 ? ', ' + pick(r, NAMES) : '');
  if (k < 0.64) return pick(r, NAMES) + ' is between ' + pick(r, NUMS) + ' and ' + pick(r, NUMS);
  if (k < 0.68) return pick(r, ['vary', 'solve for', 'find']) + ' ' + pick(r, NAMES);
  if (k < 0.71) return 'tolerance ' + pick(r, ['1e-6', '1e-9', '5', 'x', '1e-4']);
  if (k < 0.75) return pick(r, NAMES) + ' = ' + pick(r, NUMS) + ' # comment';
  if (k < 0.78) return '';
  return pick(r, NAMES) + ' = ' + expr(r, 1);
}

function damage(r, text) {
  const junk = ['@', ')', '(', ',', '1e', '1.2.3', ' b a', '$', '€5', '<=', '??'];
  const at = Math.floor(r() * (text.length + 1));
  return text.slice(0, at) + pick(r, junk) + text.slice(at);
}

function sheet(r) {
  const n = 1 + Math.floor(r() * 6);
  let lines = Array.from({ length: n }, () => line(r));
  if (r() < 0.2) { const i = Math.floor(r() * n); lines[i] = damage(r, lines[i]); }
  return lines.join('\n');
}

const bitsOf = v => Array.from(v, x => Object.is(x, -0) ? '-0' : String(x));

function modelDiff(text) {
  const a = oracle.build(text), b = engine.build(text);
  const want = {
    names: a.names, unk: a.unk, kinds: a.out.map(o => o.k), err: a.err, ints: a.ints, ask: a.ask, auto: a.auto, strict: a.strict, sf: a.sf,
    tol: { feas: a.tol.feas, whole: a.tol.whole, audit: a.tol.audit, set: a.tol.set },
    obj: a.obj && [a.obj.sign, a.obj.line, a.obj.label, [...a.obj.ids]],
    cons: a.cons.map(c => [c.op, c.line, [...c.ids].sort()]),
    outSlots: a.out.map(o => o.slot === undefined ? null : o.slot)
  };
  const got = {
    names: b.names, unk: b.unk, kinds: b.out.map(o => o.k), err: b.err, ints: b.ints, ask: b.ask, auto: b.auto, strict: b.strict, sf: b.sf,
    tol: { feas: b.tol.feas, whole: b.tol.whole, audit: b.tol.audit, set: b.tol.set },
    obj: b.obj && [b.obj.sign, b.obj.line, b.obj.label, [...b.obj.ids]],
    cons: b.cons.map(c => [c.op, c.line, [...c.ids].sort()]),
    outSlots: b.out.map(o => o.slot === undefined ? null : o.slot)
  };
  if (canonical(got) !== canonical(want)) return 'model differs: ' + JSON.stringify(got) + ' want ' + JSON.stringify(want);
  if (a.err < 0) {
    if (canonical(bitsOf(b.g0)) !== canonical(bitsOf(a.g0))) return 'g0 differs';
    const Ea = a.run(a.g0), Eb = b.run(b.g0);
    if (canonical(bitsOf(Eb)) !== canonical(bitsOf(Ea))) return 'run(g0) differs';
    for (let i = 0; i < a.cons.length; i++) {
      const x = [a.cons[i].l(Ea), a.cons[i].r(Ea), a.cons[i].s, a.holds(a.cons[i], Ea)], y = [b.cons[i].l(Eb), b.cons[i].r(Eb), b.cons[i].s, b.holds(b.cons[i], Eb)];
      if (canonical(bitsOf(y.map(Number))) !== canonical(bitsOf(x.map(Number)))) return 'constraint ' + i + ' differs';
    }
    if (a.obj && !Object.is(a.obj.f(Ea), b.obj.f(Eb))) return 'goal value differs';
  } else if (a.err !== b.err) return 'error line differs';
  return null;
}

const intendedBase = text => /^\s*(maximi[sz]e|minimi[sz]e)\s+\(/im.test(text.replace(/[$€£]/g, '')) || engine.build(text).diagnostics.some(d => d.code === 'E_FUNCTION_ARITY' || d.code === 'E_UNKNOWN_FUNCTION' || (d.code === 'E_BAD_NUMBER' && /e$/i.test(d.message)));

const strictBreak = text => {
  const M = engine.build(text);
  if (M.err >= 0 || !M.cons.some(c => c.strict && !c.tightened)) return false;
  const was = oracle.solve(oracle.build(text));
  if (was.status !== 'solved' && was.status !== 'optimal') return false;
  const E = M.run(Array.from(was.x));
  return M.cons.some(c => c.strict && !c.tightened && !M.holds(c, E, true));
};

const intended = text => intendedBase(text) || engine.build(text).diagnostics.some(d => d.code === 'I_STRICT_INTEGER') || strictBreak(text);

const oneSubProblem = rec => (rec.notes ? { ...rec, notes: rec.notes.map(n => n.replace('across 1 sub-problems', 'across 1 sub-problem')) } : rec);
const MOVED = /^Strict < and > are treated|^Nothing marked free\.|^A strict rule is tight/;

test('P-build: 6000 random sheets build the same model as legacy', () => {
  const r = rng(0xB011D);
  const failures = [];
  let errors = 0, clean = 0, skipped = 0;
  for (let i = 0; i < 6000; i++) {
    const text = sheet(r);
    const d = modelDiff(text);
    if (d) {
      if (intended(text)) { skipped++; continue; }
      if (failures.length < 6) failures.push(JSON.stringify(text) + ': ' + d.slice(0, 400));
    } else if (oracle.build(text).err >= 0) errors++; else clean++;
  }
  eq(failures, []);
  ok(clean > 2000, 'only ' + clean + ' sheets without errors');
  ok(errors > 400, 'only ' + errors + ' sheets with errors');
  ok(skipped < 600, 'too many skipped as intended differences: ' + skipped);
});

test('P-build: 400 random sheets solve to the same snapshot as legacy', () => {
  const r = rng(0x5014E);
  const failures = [];
  let solved = 0, rerouted = 0, numericCompared = 0;
  for (let i = 0; i < 400; i++) {
    const text = sheet(r);
    if (intended(text)) continue;
    const a = oneSubProblem(legacyAsV2(snapshotSheet(oracle, text))), b = v2Normal(snapshotSheet(engine, text));
    if (isNumericMethod(a) && isNumericMethod(b)) {
      numericCompared++;
      continue;
    }
    if (canonical(a) !== canonical(b)) {
      const cls = engine.build(text).classes.sheet, nonlinear = cls !== 'affine' && cls !== 'constant';
      const lost = nonlinear && ((a.method && a.method.startsWith('exact simplex') && !(b.method && b.method.startsWith('exact simplex'))) || (a.trust === 'verified' && b.trust === 'unproven' && a.status === b.status));
      if (lost) { rerouted++; continue; }
      if (failures.length < 4) failures.push(JSON.stringify(text));
      continue;
    }
    if (a.status) solved++;
  }
  eq(failures, []);
  ok(solved > 60, 'only ' + solved + ' sheets reached the solver');
  ok(rerouted < solved, 'too many sheets left the linear path: ' + rerouted);
  ok(numericCompared > 50, 'only ' + numericCompared + ' numeric sheets compared');
});

const won = st => st === 'solved' || st === 'optimal' || st === 'unbounded';

function point(M, x) {
  const xs = Array.from(x);
  return { resid: residual(M, xs), goal: M.obj ? M.obj.sign * evaluate(M.obj.ast, environment(M, xs)) : 0 };
}

function verdict(M, S, L) {
  const ta = M.tol.audit, pn = point(M, S.x), po = point(M, L.x);
  const unsound = (st, p) => won(st) && !(p.resid <= ta);
  const refuted = (st, p, other, q) => q.resid <= ta && ((st === 'infeasible' && (other === 'solved' || other === 'optimal')) || (st === 'optimal' && won(other) && M.obj && q.goal < p.goal - 1e-6 * (1 + Math.abs(p.goal))));
  return { unsoundNew: unsound(S.status, pn), unsoundOld: unsound(L.status, po), refutedNew: refuted(S.status, pn, L.status, po), refutedOld: refuted(L.status, po, S.status, pn) };
}

test('P-solve: on 1500 random sheets the numeric answers are no less sound than the legacy ones, judged by the independent audit', () => {
  const tally = { n: 0, unsoundNew: 0, unsoundOld: 0, refutedNew: 0, refutedOld: 0 };
  for (const seed of [0x5014E, 0xABCDE, 0x12345]) {
    const r = rng(seed);
    for (let i = 0; i < 500; i++) {
      const text = sheet(r);
      if (intended(text)) continue;
      const a = oneSubProblem(legacyAsV2(snapshotSheet(oracle, text))), b = v2Normal(snapshotSheet(engine, text));
      if (!(isNumericMethod(a) && isNumericMethod(b))) continue;
      const M = engine.build(text), v = verdict(M, engine.solve(M), oracle.solve(oracle.build(text)));
      tally.n++;
      for (const k of Object.keys(v)) if (v[k]) tally[k]++;
    }
  }
  ok(tally.n > 300, 'only ' + tally.n + ' numeric sheets judged');
  ok(tally.unsoundNew <= tally.unsoundOld, 'answers whose own point fails the audit: engine ' + tally.unsoundNew + ', legacy ' + tally.unsoundOld);
  ok(tally.refutedNew <= tally.refutedOld, 'answers refuted by the other side\'s feasible point: engine ' + tally.refutedNew + ', legacy ' + tally.refutedOld);
});
