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

const errors = text => build(text).diagnostics.filter(d => d.severity === 'error').map(d => [d.code, d.line, d.message, d.fix && d.fix.insert]);

test('an impossible date is an error that offers the spaced subtraction', () => {
  eq(errors('y = 2026-02-30'), [['E_DATE_INVALID', 0, 'Not a calendar date: 2026-02-30', '2026 - 02 - 30']]);
});

test('impossible dates: month 13, day 31 of a short month, 29 February of a common year', () => {
  eq(errors('d = 2026-13-01').map(e => e[0]), ['E_DATE_INVALID']);
  eq(errors('d = 2027-04-31').map(e => e[0]), ['E_DATE_INVALID']);
  eq(errors('x = 5\nd = 2026-02-29').map(e => [e[0], e[1]]), [['E_DATE_INVALID', 1]]);
  eq(errors('d = 2028-02-29'), []);
});

test('an impossible date inside a rule is the same error on that line', () => {
  eq(errors('maximize x\nx <= 2026-02-30').map(e => [e[0], e[1]]), [['E_DATE_INVALID', 1]]);
});

test('the spaced form and a date in a comment stay plain', () => {
  eq(views('y = 2026 - 02 - 30')[0].value, 2026 - 2 - 30);
  eq(errors('# due 2026-02-30\nd = 1'), []);
});

const notes = text => build(text).diagnostics.filter(d => d.code === 'I_DATE_READ').map(d => [d.line, d.message]);

test('the date note names the first date literal once', () => {
  eq(notes('x = 5\ny = 2026-12-31\nz = 2027-01-01 - y'), [[1, '2026-12-31 read as a date']]);
  eq(notes('a = 3 + 4'), []);
  eq(notes('# 2026-12-31\na = 2026 - 12 - 31'), []);
});
