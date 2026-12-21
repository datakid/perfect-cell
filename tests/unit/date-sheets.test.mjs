import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const DAY = 86400000;
const days = (y, m, d) => Date.UTC(y, m - 1, d) / DAY;
const answer = text => {
  const M = build(text);
  const R = solve(M);
  return Object.fromEntries(M.names.map((n, i) => [n, R.E[i]]));
};

const cases = [
  ['gap = 2027-04-01 - 2027-03-12', { gap: 20 }],
  ['due = 2027-06-30\ntoday = 2027-06-01\nleft = due - today', { left: 29 }],
  ['start = 2027-01-31\nend = start + 30', { end: days(2027, 3, 2) }],
  ['a = 2028-02-28 + 1\nb = 2027-02-28 + 1', { a: days(2028, 2, 29), b: days(2027, 3, 1) }],
  ['year = 365 * 4 + 1\nspan = 2028-01-01 - 2024-01-01', { year: 1461, span: 1461 }],
  ['first = 2026-12-31\nlast = 2027-12-31\nspan = last - first', { span: 365 }],
  ['x = 2100-02-28 + 1', { x: days(2100, 3, 1) }],
  ['x = 2000-02-28 + 1', { x: days(2000, 2, 29) }]
];

for (const [sheet, want] of cases) {
  test('date sheet: ' + sheet.replace(/\n/g, ' | '), () => {
    const got = answer(sheet);
    for (const [k, v] of Object.entries(want)) eq(got[k], v, k);
  });
}
