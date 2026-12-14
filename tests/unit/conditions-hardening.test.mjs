import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const value = (text, line = 1) => {
  const M = build(text);
  return lineViews(M, solve(M))[line].value;
};

test('a condition inside the first branch keeps its own else', () => {
  eq(value('x = 5\ny = if x > 1 then if x > 9 then 1 else 2 else 3'), 2);
  eq(value('x = 5\ny = if x > 1 then if x > 3 then 1 else 2 else 3'), 1);
  eq(value('x = 0\ny = if x > 1 then if x > 3 then 1 else 2 else 3'), 3);
  eq(value('x = 5\ny = if x > 1 then if x > 3 then if x > 9 then 1 else 2 else 3 else 4'), 2);
});

test('brackets and commas inside a branch belong to the branch', () => {
  eq(value('x = 5\ny = if x > 1 then (2 + 3) else 4'), 5);
  eq(value('x = 5\ny = if x > 1 then max(1, 7) else 0'), 7);
  eq(value('x = 5\ny = if x > 1 then sum([1, 2, 3]) else 0'), 6);
  eq(value('x = 0\ny = if x > 1 then 1 else max(2, 8)'), 8);
  eq(value('x = 5\ny = max(if x > 1 then (2 + 3) else 4, 1)'), 5);
  eq(value('x = 5\ny = (if x > 1 then 2 else 3) + (if x > 9 then 10 else 20)'), 22);
});
