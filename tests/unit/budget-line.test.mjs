import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, examples } from '../../src/engine/index.js';
import { simplex } from '../../src/engine/solvers/lp/tableau.js';
import { lineViews } from '../../src/engine/view.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const KNAP = 'q0, q1, q2, q3, q4, q5, q6, q7, q8, q9 are whole\n' + Array.from({ length: 10 }, (_, i) => 'q' + i + ' between 0 and 3').join('\n') + '\n' + [7, 11, 13, 17, 19, 23, 29, 31, 37, 41].map((w, i) => w + '*q' + i).join(' + ') + ' <= 140\nvalue = ' + [9, 12, 15, 18, 22, 25, 31, 33, 40, 44].map((w, i) => w + '*q' + i).join(' + ') + '\nmaximize value';
const ROSENBROCK = 'minimize ' + Array.from({ length: 7 }, (_, i) => '(1 - v' + i + ')^2 + 100*(v' + (i + 1) + ' - v' + i + '^2)^2').join(' + ');

const run = text => solve(build(text));
const budgetNotes = R => R.notes.filter(n => /^N_BUDGET/.test(n.code)).map(n => n.text);
const same = (a, b) => JSON.stringify([a.status, a.trust, a.f, Array.from(a.x), a.method, a.runs, a.nodes, Math.round(a.work)]) === JSON.stringify([b.status, b.trust, b.f, Array.from(b.x), b.method, b.runs, b.nodes, Math.round(b.work)]);

test('budget: the line is a declaration row that shows the number, and the model carries it', () => {
  const M = build('budget 500000\nx + y = 3\nx - y = 1');
  eq(M.err, -1);
  eq(M.budget, { value: 500000, line: 0 });
  eq(M.out[0], { k: 'decl', tag: 'budget 500,000' });
  eq(lineViews(M, solve(M))[0], { k: 'decl', tag: 'budget 500,000' });
  eq(build('x + y = 3').budget, null);
});

test('budget: a number outside 1e4 to 1e10, or not a number, or a second line is an error with its own message', () => {
  const message = text => {
    const M = build(text);
    return M.out.find(r => r.k === 'err')?.err ?? null;
  };
  eq(message('budget 9999\nx = ?'), 'Budget must be a number from 1e4 to 1e10');
  eq(message('budget 1e11\nx = ?'), 'Budget must be a number from 1e4 to 1e10');
  eq(message('budget lots\nx = ?'), 'Budget must be a number from 1e4 to 1e10');
  eq(message('budget 1e4\nx = ?'), null);
  eq(message('budget 1e10\nx = ?'), null);
  eq(message('budget 1e5\nbudget 2e5\nx = ?'), 'Budget already set on line 1');
  const twice = build('budget 1e5\nx = ?\nbudget 2e5');
  eq(twice.budget, { value: 100000, line: 0 });
  const d = twice.diagnostics.find(x => x.code === 'E_BUDGET_TWICE');
  eq([d.line, d.fix.label], [2, 'Delete line']);
  eq(twice.diagnostics.find(x => x.code === 'E_BUDGET_RANGE'), undefined);
  const range = build('budget 100\nx = ?').diagnostics.find(x => x.code === 'E_BUDGET_RANGE');
  eq([range.line, range.from, range.to, range.fix], [0, 7, 10, { label: 'Use 1e4', line: 0, from: 7, to: 10, insert: '1e4' }]);
  const late = build('budget 1e5\nx = ?\n  budget 2e5  # again').diagnostics.find(x => x.code === 'E_BUDGET_TWICE');
  eq([late.line, late.from, late.to, late.fix.from, late.fix.to], [2, 9, 12, 0, 21]);
});

test('budget: a budget that is never reached changes nothing, to the last bit', () => {
  for (const text of [KNAP, ROSENBROCK, examples[0].t, examples[2].t, 'x + y <= 10\nmaximize x + 2*y\ny <= 4', 'x^2 + y^2 = 25\nx - y = 1']) {
    const plain = run(text);
    const big = run('budget 1e10\n' + text);
    ok(same(plain, big), text.slice(0, 40));
    eq(budgetNotes(big), []);
  }
});

test('budget: a small budget stops the search, says where, and never claims a proof', () => {
  const S = run('budget 2e4\n' + ROSENBROCK);
  eq(S.trust, 'unproven');
  eq(budgetNotes(S), ['Stopped at the budget on line 1 in the multi-start search. The answer is the best found so far.']);
  ok(S.status === 'optimal' && S.f < 1e-6, S.status + ' ' + S.f);
});

test('budget: a linear whole-number sheet stopped before any answer says so, stays inside the budget and never says none exists', () => {
  for (const budget of [1e4, 5e4, 2e5]) {
    const R = run('budget ' + budget + '\n' + KNAP);
    eq([R.status, R.trust, R.method], ['infeasible', 'unproven', '']);
    eq(budgetNotes(R), ['Stopped at the budget on line 1 in the simplex before any answer fit every rule. This does not show that none exists.']);
    ok(R.work <= budget + 3000, 'work ' + R.work + ' for ' + budget);
    eq(R.notes.filter(n => n.code === 'N_PROOF_CONTRADICT'), []);
  }
});

test('budget: a cut whole-number search keeps the best answer found, labelled, and stops charging work at the limit', () => {
  const full = run(KNAP);
  const R = run('budget 5e5\n' + KNAP);
  eq([R.status, R.trust, R.method], ['optimal', 'unproven', 'exact simplex + branch & bound']);
  ok(R.f < full.f && R.f > 0, 'f ' + R.f + ' against ' + full.f);
  ok(R.nodes < full.nodes, R.nodes + ' against ' + full.nodes);
  eq(budgetNotes(R), ['Stopped at the budget on line 1 in the simplex. The answer is the best found so far.']);
  ok(R.work > 5e5 && R.work <= 5e5 + 3000, 'work ' + R.work);
  eq(R.notes.filter(n => n.code === 'N_WHOLE_CUT').length, 1);
  eq(R.notes.filter(n => n.code === 'N_WHOLE_PROVEN').length, 0);
});

test('budget: a linear sheet proven impossible keeps its note, but a stop in the later search caps the trust at unproven', () => {
  const text = 'x + y <= 1\nx + y >= 3\nminimize x';
  const full = run(text);
  eq([full.status, full.trust, budgetNotes(full)], ['infeasible', 'exact', []]);
  const R = run('budget 1e4\n' + text);
  eq([R.status, R.trust], ['infeasible', 'unproven']);
  eq(budgetNotes(R), ['Stopped at the budget on line 1 in the multi-start search. The answer is the best found so far.']);
  eq(R.notes.filter(n => n.code === 'N_PROOF_CONTRADICT').length, 1);
});

test('budget: a nonlinear whole-number search names the first place it stopped, and one stopped between sub-problems says branch and bound and visits fewer of them', () => {
  const text = 'a, b, c, d are whole\n' + ['a', 'b', 'c', 'd'].map(v => v + ' between 0 and 9').join('\n') + '\na^2 + b^2 + c^2 + d^2 <= 150\nvalue = 3*a + 2*b + 5*c + 4*d + a*b\nmaximize value';
  const full = run(text);
  const R = run('budget 1e6\n' + text);
  eq([R.status, R.trust], ['optimal', 'unproven']);
  eq(budgetNotes(R), ['Stopped at the budget on line 1 in the branch and bound. The answer is the best found so far.']);
  ok(R.nodes < full.nodes, R.nodes + ' against ' + full.nodes);
  eq(budgetNotes(full), []);
  const early = run('budget 5e5\n' + text);
  eq([early.status, early.trust], ['optimal', 'unproven']);
  eq(budgetNotes(early), ['Stopped at the budget on line 1 in the multi-start search. The answer is the best found so far.']);
});

test('budget: the ranges of a solved sheet are not cut by the budget that the solve itself stayed under', () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(v => v + ' >= 0').concat(['a + b + c + d + e + f + g + h <= 40', '2*a + b + 3*c + d <= 30', 'a + 4*b + c + 2*e <= 35', 'c + d + 2*f + g <= 28', 'e + f + 3*g + h <= 33', 'a + h >= 2', 'b + g >= 3', 'c + f >= 1', 'd + e >= 4']);
  const text = rows.join('\n');
  const full = run(text);
  ok(full.work > 1e5, 'work ' + full.work);
  const R = run('budget 1e4\n' + text);
  eq([R.status, R.trust], ['solved', 'exact']);
  eq(R.ranges, full.ranges);
  eq(R.unique, full.unique);
  eq(budgetNotes(R), []);
  eq(R.work, full.work);
});

test('budget: the simplex stops with nothing when its limit is reached, at every limit, and never returns a half answer', () => {
  const A = [[1, 2, 1], [3, 1, 2], [1, 1, 1], [2, 1, 3]], ops = ['<', '>', '<', '>'], b = [10, 4, 7, 5], c = [-1, -2, -1];
  const whole = simplex(A, ops, b, c, 1e-7, { work: 0 });
  eq(whole.status, 'optimal');
  let stopped = 0, finished = 0;
  for (let limit = 0; limit < 1200; limit += 7) {
    const W = { work: 0, limit };
    const r = simplex(A, ops, b, c, 1e-7, W);
    if (r === null) { eq(W.stopped, 'simplex'); stopped++; }
    else { eq(r, whole); eq(W.stopped, undefined); finished++; }
  }
  ok(stopped > 20 && finished > 20, stopped + ' stopped, ' + finished + ' finished');
  const none = simplex(A, ops, b, c, 1e-7, { work: 0, limit: 0 });
  eq(none, null);
  const meter = { work: 0 };
  simplex(A, ops, b, c, 1e-7, meter);
  eq(simplex(A, ops, b, c, 1e-7, { work: 0, limit: meter.work }), whole);
  eq(simplex(A, ops, b, c, 1e-7, { work: 0, limit: meter.work - 1 }), null);
});

test('budget: the same sheet and budget give the same result every time, and the line number is the budget line', () => {
  const text = 'x >= 0\nbudget 1e4\n' + ROSENBROCK;
  const a = run(text);
  const b = run(text);
  ok(same(a, b));
  eq(budgetNotes(a), ['Stopped at the budget on line 2 in the multi-start search. The answer is the best found so far.']);
});

test('budget: a sheet that is solved inside its budget has no note, and a cut search is never trusted as exact', () => {
  const R = run('budget 1e4\nx + y = 3\nx - y = 1');
  eq([R.status, R.trust], ['solved', 'exact']);
  eq(budgetNotes(R), []);
  const cut = run('budget 5e5\n' + KNAP);
  eq(cut.trust, 'unproven');
});

test('budget: with a very large budget every example, golden and corpus sheet gives the answer it gives without one', () => {
  const sheets = examples.map(e => e.t);
  const parts = readFileSync(join(ROOT, 'tests/golden/sheets.txt'), 'utf8').split(/^=== (.*)\n/m);
  for (let i = 2; i < parts.length; i += 2) sheets.push(parts[i]);
  for (const f of readdirSync(join(ROOT, 'tests/corpus'))) {
    if (!f.endsWith('.json') || f.startsWith('known')) continue;
    for (const c of JSON.parse(readFileSync(join(ROOT, 'tests/corpus', f), 'utf8'))) if (c.sheet) sheets.push(c.sheet);
  }
  let compared = 0;
  for (const text of sheets) {
    const M = build(text);
    if (M.err >= 0 || M.budget || !text.trim() || /\bbudget\b/i.test(text)) continue;
    const plain = solve(M);
    const big = solve(build('budget 1e10\n' + text));
    if (big.status !== plain.status || big.trust !== plain.trust || JSON.stringify(Array.from(big.x)) !== JSON.stringify(Array.from(plain.x))) {
      ok(false, 'differs: ' + JSON.stringify(text).slice(0, 100));
    }
    compared++;
  }
  ok(compared > 120, 'compared ' + compared);
});
