import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const views = text => {
  const M = build(text);
  return [lineViews(M, solve(M)), M];
};

test('a list literal and an aggregate give a number', () => {
  eq(views('sum([4, 5, 6])')[0][0].value, 15);
  eq(views('avg([1, 2, 2])')[0][0].value, 5 / 3);
  eq(views('max([3, 9, 4])')[0][0].value, 9);
  eq(views('min([3, 9, 4])')[0][0].value, 3);
  eq(views('count([3, 9, 4])')[0][0].value, 3);
});

test('a range counts whole numbers from first to last', () => {
  eq(views('sum(1..12)')[0][0].value, 78);
  eq(views('count(1..12)')[0][0].value, 12);
  eq(views('avg(1..4)')[0][0].value, 2.5);
});

test('a named list shows its values and feeds later lines', () => {
  const [v] = views('prices = [4, 5, 6]\ntotal = sum(prices) * 2');
  eq([v[0].k, v[0].items], ['list', [4, 5, 6]]);
  eq(v[1].value, 30);
});

test('lists work element by element', () => {
  const [v] = views('a = [1, 2, 3]\nb = a * 2 + 1\nsum(b)');
  eq([v[1].items, v[2].value], [[3, 5, 7], 15]);
  eq(views('sum([10, 20] / [2, 4])')[0][0].value, 10);
});

test('a list can come after the line that uses it', () => {
  eq(views('total = sum(prices)\nprices = [1, 2, 3]')[0][0].value, 6);
});

test('wrong list use is named', () => {
  const lengths = build('sum([1, 2] + [1, 2, 3])');
  eq(lengths.out[0].k, 'err');
  eq(lengths.diagnostics.some(d => d.code === 'E_LIST_LENGTH'), true);
  const use = build('p = [1, 2]\nx = ?\nx + p = 5');
  eq(use.diagnostics.some(d => d.code === 'E_LIST_USE'), true);
  eq(build('r = sum(5..1)').diagnostics.some(d => d.code === 'E_RANGE_BAD'), true);
});

test('functions with several arguments keep their meaning', () => {
  eq(views('min(4, 2, 8)')[0][0].value, 2);
  eq(views('max(1, 5)')[0][0].value, 5);
});
