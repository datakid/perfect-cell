import { test, eq } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { SPEC } from '../../src/data/spec.js';

const notes = text => build(text).diagnostics.filter(d => d.code === 'I_STRICT_INTEGER').map(d => d.message);
const head = 'Strict < and > on whole numbers are tightened: ';

test('the whole-number note quotes the rule the user wrote and its reading', () => {
  eq(notes('x is whole\nx > 3\nminimize x'), [head + '“x > 3” is read as “x ≥ 4”.']);
  eq(notes('x is whole\nx < 5\nmaximize x'), [head + '“x < 5” is read as “x ≤ 4”.']);
  eq(notes('x is whole\nx < 5.5\nmaximize x'), [head + '“x < 5.5” is read as “x ≤ 5”.']);
});

test('the reading keeps the left side and right side as written', () => {
  eq(notes('x is whole\ny is whole\nx + y < 10.5\nmaximize x'), [head + '“x + y < 10.5” is read as “x + y ≤ 10”.']);
  eq(notes('x is whole\nx + 1 > 3\nminimize x'), [head + '“x + 1 > 3” is read as “x + 1 ≥ 4”.']);
  eq(notes('x is whole\n2 * x < 7\nmaximize x'), [head + '“2 * x < 7” is read as “2 * x ≤ 6”.']);
  eq(notes('x is whole\nx is more than 3\nminimize x'), [head + '“x is more than 3” is read as “x ≥ 4”.']);
  eq(notes('x is whole\ny is whole\nx > y\nminimize x'), [head + '“x > y” is read as “x ≥ y + 1”.']);
});

test('each strict rule gets its own note', () => {
  eq(notes('x is whole\n0 < x\nx < 5.5\nmaximize x').length, 2);
});

test('rules made from a set are marked as generated and the user keeps one', () => {
  const M = build('x in {1, 3, 7, 12}\nmaximize x\nx <= 10');
  eq(M.cons.filter(c => !c.gen).length, 1);
  eq(M.cons.filter(c => c.gen).length > 1, true);
  eq(build('x between 0 and 10\ny >= 2').cons.filter(c => c.gen).length, 0);
});

test('spec item 10 is not built yet and item 18 is', () => {
  eq([SPEC[9][0], SPEC[17][0]], [0, 1]);
  eq([SPEC[9][1], SPEC[17][1]], ['AST and exact derivatives', 'Language']);
});

test('the sub-problem count is singular for one', async () => {
  const { solve } = await import('../../src/engine/index.js');
  const text = sheet => solve(build(sheet)).notes.map(n => n.text).filter(t => /sub-problem/.test(t));
  eq(text('x is whole\nx > 3\nminimize x'), ['Whole numbers proven by branch and bound across 1 sub-problem.']);
  eq(text('x is whole\nx <= 3.5\nmaximize x'), ['Whole numbers proven by branch and bound across 3 sub-problems.']);
});
