import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const DAY = 86400000;
const days = text => Date.parse(text + 'T00:00:00Z') / DAY;
const views = text => {
  const M = build(text);
  const R = solve(M);
  return lineViews(M, R);
};

test('a calendar date counts days since 1970 and prints as a date', () => {
  const [v] = views('due = 2026-12-12 + 90');
  eq([v.value, v.date], [days('2027-03-12'), true]);
});

test('dates behave across leap years and month ends', () => {
  eq(views('a = 2024-02-29')[0].value, days('2024-02-29'));
  eq(views('b = 1970-01-01')[0].value, 0);
  eq(views('c = 2026-12-31 + 1')[0].value, days('2027-01-01'));
});

test('the difference of two dates is a plain number of days', () => {
  const [v] = views('gap = 2027-03-12 - 2026-12-12');
  eq([v.value, v.date === true], [90, false]);
});

test('a name built from a date prints as a date', () => {
  const v = views('start = 2026-01-01\nend = start + 30');
  eq([v[1].value, v[1].date], [days('2026-01-31'), true]);
});

test('an impossible date is left as arithmetic', () => {
  eq(views('y = 2026-02-30')[0].value, 2026 - 2 - 30);
});
