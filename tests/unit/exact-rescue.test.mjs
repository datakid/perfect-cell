import fs from 'node:fs';
import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const sheets = JSON.parse(fs.readFileSync(new URL('./l2-gap-sheets.json', import.meta.url), 'utf8'));

const run = text => {
  const M = build(text);
  const r = solve(M);
  return [r.status, r.trust];
};

test('a degenerate 12 x 124 sheet whose float basis verifies but is not unique is proven exact, not left verified', () => {
  eq(run(sheets['degenerate-optimal-12x124']), ['optimal', 'exact']);
});

test('an infeasible 12 x 124 sheet is proven exact from the float basis when the cold exact search runs out of work', () => {
  eq(run(sheets['infeasible-12x124']), ['infeasible', 'exact']);
});
