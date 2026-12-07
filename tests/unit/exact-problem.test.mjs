import { test, eq, ok, throws } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { analyseSheet } from '../oracle/check-cert.mjs';
import { exactProblem, solveExact } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

const show = p => ({ n: p.n, rows: p.rows.map(r => [r.a.map(Q.toString), r.op, Q.toString(r.b)]), c: p.c.map(Q.toString) });

test('exactProblem: rows are left minus right, operators are spelled out, goals become minimisation', () => {
  const M = build('maximize 3*x + 2*y\nx + y <= 4\n1 <= x\ny >= 2*x - 3');
  const p = exactProblem(M);
  eq(show(p), { n: 2, rows: [[['1', '1'], '<=', '4'], [['-1', '0'], '<=', '-1'], [['2', '1'], '>=', '-3']].slice(0, 2).concat([[['-2', '1'], '>=', '-3']]), c: ['-3', '-2'] });
  eq([p.lo, p.hi, p.inexact], [[null, null], [null, null], false]);
  eq(show(exactProblem(build('minimize 0.1*x + y/3\nx + y = 1\nx >= 0'))).c, ['1/10', '1/3']);
  eq(show(exactProblem(build('minimize x\n6.5% * x >= 1'))).rows, [[['13/200'], '>=', '1']]);
  eq(show(exactProblem(build('x + y <= 3\nx >= 1'))).c, ['0', '0']);
});

test('exactProblem: constants in the objective and on both sides are folded exactly', () => {
  const M = build('minimize 2*x + 7\n0.1*x + 0.2 <= 0.5 + 0.1*y\ny <= 3');
  eq(show(exactProblem(M)).rows, [[['1/10', '-1/10'], '<=', '3/10'], [['0', '1'], '<=', '3']]);
});

test('exactProblem: the flag says when a coefficient came through a double', () => {
  eq(exactProblem(build('minimize x\npi * x >= 1')).inexact, true);
  eq(exactProblem(build('minimize x\n0.1 * x >= 1')).inexact, false);
});

test('exactProblem: sheets that are not linear, or that divide a constant by zero, have no exact problem', () => {
  eq(exactProblem(build('minimize x\nx * y >= 1')), null);
  eq(exactProblem(build('minimize x\nsqrt(x) >= 1')), null);
  eq(exactProblem(build('minimize x\nx + 1 / 0 >= 1')), null);
});

test('exactProblem: a sheet without unknowns gives a problem without variables, and unexpected failures are not hidden', () => {
  const p = exactProblem(build('1 <= 2'));
  eq([p.n, p.rows.length, p.rows[0].op, Q.toString(p.rows[0].b)], [0, 1, '<=', '1']);
  const broken = { classes: { sheet: 'affine' }, unk: [0], cons: [{ la: {}, ra: {}, op: '<' }], obj: null, affineExact: () => { throw new TypeError('boom'); }, inexactInput: () => false };
  throws(() => exactProblem(broken), /boom/);
});

test('exactProblem: a solve of a built sheet gives the exact optimum', () => {
  const p = exactProblem(build('maximize 3*x + 2*y\nx + y <= 4\nx <= 3\nx >= 0\ny >= 0'));
  const r = solveExact(p, new Budget(1e12));
  eq([r.status, Q.toString(r.f), r.x.map(Q.toString)], ['optimal', '-11', ['3', '1']]);
});

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sheetText(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(1, 4);
  const names = ['x', 'y', 'z', 'w'].slice(0, n);
  const num = () => (r() < 0.6 ? String(int(1, 9)) : (int(1, 99) / 10).toFixed(1));
  const term = () => {
    const nm = names[int(0, n - 1)];
    const k = r();
    return k < 0.6 ? num() + '*' + nm : k < 0.8 ? nm + '/' + int(2, 7) : '(' + nm + ' + ' + num() + ') * ' + int(1, 5);
  };
  const side = () => Array.from({ length: int(1, 3) }, term).join(r() < 0.8 ? ' + ' : ' - ');
  const lines = [];
  if (r() < 0.2) lines.push('t = ' + side());
  if (r() < 0.9) lines.push((r() < 0.5 ? 'maximize ' : 'minimize ') + (lines.length ? 't' : names[0] + ' + ' + side()));
  for (let k = int(0, 5); k > 0; k--) lines.push(side() + ' ' + ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1] + ' ' + side());
  if (r() < 0.2) lines.push(names[int(0, n - 1)] + ' between ' + int(0, 3) + ' and ' + int(4, 9));
  return lines.join('\n');
}

test('exactProblem: the rows and the goal of 300 random sheets equal the oracle\'s independent reading, after matching unknowns by name', () => {
  const r = rng(404);
  let compared = 0;
  for (let i = 0; i < 300; i++) {
    const text = sheetText(r);
    const M = build(text);
    const model = analyseSheet(text);
    if (!model.ok || model.ints.length) continue;
    const p = exactProblem(M);
    if (!p) continue;
    const names = M.unk.map(slot => M.names[slot].toLowerCase());
    const place = names.map(nm => model.names.indexOf(nm));
    ok(place.every(k => k >= 0) && model.n === p.n, 'unknowns differ on ' + JSON.stringify(text) + ': ' + names + ' vs ' + model.names);
    eq(p.rows.length, model.rows.length, 'row count on ' + JSON.stringify(text));
    p.rows.forEach((row, k) => {
      const o = model.rows[k];
      eq(row.op, o.op, 'operator of row ' + k + ' on ' + JSON.stringify(text));
      eq(Q.toString(row.b), Q.toString(Q.ratio(o.b[0], o.b[1])), 'constant of row ' + k + ' on ' + JSON.stringify(text));
      row.a.forEach((v, j) => eq(Q.toString(v), Q.toString(Q.ratio(o.a[place[j]][0], o.a[place[j]][1])), 'coefficient ' + j + ' of row ' + k + ' on ' + JSON.stringify(text)));
    });
    p.c.forEach((v, j) => eq(Q.toString(v), Q.toString(Q.ratio(model.c[place[j]][0], model.c[place[j]][1])), 'goal on ' + JSON.stringify(text)));
    compared++;
  }
  ok(compared > 200, 'compared ' + compared);
});
