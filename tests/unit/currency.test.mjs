import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const shown = text => {
  const M = build(text);
  return lineViews(M, solve(M)).map(v => (v.unit ? [v.shown, v.unit] : v.value));
};
const codes = text => build(text).diagnostics.map(d => d.code).join();

test('a currency amount keeps its currency through names', () => {
  eq(shown('cost = $5\ntotal = cost * 3'), [[5, '$'], [15, '$']]);
  eq(shown('a = 5€ + €2'), [[7, '€']]);
  eq(shown('a = -£5'), [[-5, '£']]);
  eq(codes('cost = $5\ntotal = cost * 3'), '');
});

test('different currencies are never added', () => {
  eq(codes('a = $5 + €4'), 'E_UNIT_MISMATCH');
  eq(codes('a = $5\nb = £4\nc = a + b'), 'E_UNIT_MISMATCH');
  eq(codes('a = $5 to €'), 'E_UNIT_MISMATCH');
});

test('one currency mixed with plain amounts keeps the old value and warns', () => {
  eq(shown('a = $5 + 3'), [8]);
  eq(codes('a = $5 + 3'), 'W_CURRENCY_IGNORED');
  eq(codes('a = $x'), 'W_CURRENCY_IGNORED');
});

test('money rates multiply out and convert', () => {
  eq(shown('p = 12 $/h\nt = 3 h\nc = p * t')[2], [36, '$']);
  eq(shown('p = 12 $/h\nt = 3 h\nq = p to $/h')[2], [12, '$/h']);
  eq(shown('a = $5 to $'), [[5, '$']]);
});
