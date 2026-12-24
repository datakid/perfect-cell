import { test, eq, near } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';

const names = M => M.unk.map(i => M.names[i]).join();

test('a money rate is a unit when the sheet measures the same thing', () => {
  const M = build('p = 2 $/kg\nmaximize w * p\nw <= 500 g\nw >= 0');
  const R = solve(M);
  eq(names(M), 'w');
  near(R.x[0], 0.5, 1e-9);
});

test('a money rate alone keeps reading a name', () => {
  eq(names(build('r = $5/kg')), 'kg');
  eq(names(build('p = 2 / kg\nw = 500 g\nc = w * p')), 'kg');
});
