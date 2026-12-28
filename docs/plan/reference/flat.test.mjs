import { test, eq, ok } from '../lib/t.mjs';
import { rng } from '../gen/lp.mjs';
import { statement, readStatement } from '../../src/engine/parse/statements.js';
import { flatStatement } from '../../src/engine/parse/flat.js';

const PARTS = ['x', 'y2', 'at', 'e', '1e5', '2.', '.5', '3', '2026-01-02', '1..4', '+', '-', '*', '<=', '=>', '==', '=', '<', '>', ' ', 'is', 'to', '4e', 'x_1', '>=', '=<', '<>', '.', '\t'];
const sorted = v => Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)));

test('flat: every line reads the same with and without the short path', () => {
  const r = rng(7);
  let taken = 0;
  for (let i = 0; i < 20000; i++) {
    let line = '';
    for (let k = 1 + Math.floor(r() * 9); k > 0; k--) line += PARTS[Math.floor(r() * PARTS.length)] + (r() < 0.6 ? ' ' : '');
    if (flatStatement(line)) taken++;
    eq(sorted(statement(line)), sorted(readStatement(line)), JSON.stringify(line));
  }
  ok(taken > 2000, 'short path taken ' + taken);
});

test('flat: words, dates, ranges, notes, brackets and money leave the short path', () => {
  for (const line of ['', '   ', 'x is whole', 'x at least 3', 'd = 2026-01-02', 'm = 1..12', 'a = 1 # note', 'a = (1 + 2)', 'a = $5', 'a = 20% of 5', 'maximize x']) eq(flatStatement(line), null, line);
});
