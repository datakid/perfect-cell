import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const views = text => {
  const M = build(text);
  return lineViews(M, solve(M));
};
const flags = text => views(text).map(v => v.date === true);

test('a date plus a function of plain numbers still prints as a date', () => {
  eq(flags('x = 3\nend = 2027-01-31 + abs(x)'), [false, true]);
});

test('a function of a date is a plain number', () => {
  eq(flags('d = 2027-01-31\nm = abs(d)'), [true, false]);
});

test('a plain number defined after a date does not borrow its date', () => {
  eq(flags('d = 2027-01-31\nn = 4\nm = n + 1'), [true, false, false]);
});

test('a date defined after a plain number is still found through its name', () => {
  eq(flags('a = 5\nd = 2027-01-31\nend = d + 1\nspan = end - d'), [false, true, true, false]);
});
