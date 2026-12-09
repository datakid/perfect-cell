import { test, eq, ok } from '../lib/t.mjs';
import { analyseSheet, checkCertificate } from '../oracle/check-cert.mjs';
import { solveExact, certificateOf } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const quantity = pair => Q.ratio(pair[0], pair[1]);

function problemOf(model) {
  return {
    n: model.n,
    rows: model.rows.map(r => ({ a: r.a.map(quantity), op: r.op, b: quantity(r.b) })),
    lo: Array(model.n).fill(null),
    hi: Array(model.n).fill(null),
    c: model.c.map(quantity)
  };
}

function sheetText(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(1, 4);
  const names = ['x', 'y', 'z', 'w'].slice(0, n);
  const num = () => (r() < 0.7 ? String(int(1, 9)) : (int(1, 99) / 10).toFixed(1));
  const side = () => {
    const parts = names.filter(() => r() < 0.7).map(nm => (r() < 0.25 ? '-' : '') + num() + '*' + nm);
    return parts.length ? parts.join(' + ').replace('+ -', '- ') : num() + '*' + names[0];
  };
  const lines = [];
  if (r() < 0.9) lines.push((r() < 0.5 ? 'maximize ' : 'minimize ') + side());
  for (let k = int(0, 6); k > 0; k--) lines.push(side() + ' ' + ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1] + ' ' + (r() < 0.2 ? '-' : '') + num());
  if (r() < 0.25) lines.push(names[int(0, n - 1)] + ' between ' + int(0, 3) + ' and ' + int(2, 9));
  return lines.join('\n');
}

test('P-lp: for 600 random sheets the oracle accepts the certificate of every exact result, read from the oracle\'s own rows', () => {
  const r = rng(6502);
  const seen = { optimal: 0, infeasible: 0, unbounded: 0 };
  for (let i = 0; i < 600; i++) {
    const text = sheetText(r);
    const model = analyseSheet(text);
    if (!model.ok || model.ints.length || model.n === 0) continue;
    const problem = problemOf(model);
    const result = solveExact(problem, new Budget(1e12));
    ok(result.status !== 'limit', 'limit on ' + text);
    seen[result.status]++;
    const cert = certificateOf(problem, result);
    ok(cert !== null, 'no certificate for ' + text);
    const verdict = checkCertificate(text, cert);
    ok(verdict.ok, 'oracle refused ' + cert.kind + ' on ' + JSON.stringify(text) + ': ' + verdict.reason);
  }
  ok(seen.optimal > 100 && seen.infeasible > 40 && seen.unbounded > 40, JSON.stringify(seen));
});

test('P-lp: the oracle refuses almost every certificate that has been tampered with, of each kind', () => {
  const r = rng(6503);
  const count = { 'lp-optimal': [0, 0], 'lp-unbounded': [0, 0], 'lp-infeasible': [0, 0] };
  for (let i = 0; i < 800; i++) {
    const text = sheetText(r);
    const model = analyseSheet(text);
    if (!model.ok || model.ints.length || model.n === 0) continue;
    const problem = problemOf(model);
    const cert = certificateOf(problem, solveExact(problem, new Budget(1e12)));
    if (!cert) continue;
    const bump = list => list.map((v, k) => (k === 0 ? Q.toString(Q.add(Q.from(v), Q.from(1))) : v));
    const negate = list => list.map(v => Q.toString(Q.neg(Q.from(v))));
    const empty = cert.kind === 'lp-optimal' ? !cert.y.length : false;
    if (empty) continue;
    const bad = cert.kind === 'lp-optimal' ? { ...cert, y: bump(cert.y) } : cert.kind === 'lp-unbounded' ? { ...cert, ray: negate(cert.ray) } : { ...cert, u: bump(cert.u) };
    count[cert.kind][0]++;
    if (!checkCertificate(text, bad).ok) count[cert.kind][1]++;
  }
  for (const [kind, [total, refused]] of Object.entries(count)) ok(total > 30 && refused >= 0.9 * total, kind + ' refused ' + refused + ' of ' + total);
});
