import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const answer = sheet => { const M = build(sheet), r = solve(M); return { r, at: name => r.E[M.names.indexOf(name)] }; };

test('a zero power of an unknown is the number one in a goal', () => {
  const { r, at } = answer('minimize 3 * x^0 + x^2\nx between 0 and 5');
  eq(r.status, 'optimal');
  eq([at('x'), r.f], [0, 3]);
});

test('a zero power of an unknown that the goal otherwise ignores does not stop the answer', () => {
  const { r, at } = answer('minimize y^0 + x^2\nx between -1 and 5\ny between 0 and 1');
  eq(r.status, 'optimal');
  eq([at('x'), r.f], [0, 1]);
});

test('a zero power of an unknown is the number one in a rule', () => {
  const { r, at } = answer('minimize x^2\nx^0 <= 2\nx between -1 and 5');
  eq(r.status, 'optimal');
  eq(at('x'), 0);
  const none = answer('minimize x^2\nx^0 >= 2\nx between -1 and 5');
  eq(none.r.status, 'infeasible');
});

test('a zero power next to a linear goal answers too', () => {
  const { r, at } = answer('minimize x^0 + x\nx between 1 and 5');
  eq(r.status, 'optimal');
  eq([at('x'), r.f], [1, 2]);
});
