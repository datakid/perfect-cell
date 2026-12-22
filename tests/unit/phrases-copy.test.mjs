import { test, eq, ok } from '../lib/t.mjs';
import { start, normalize, sub, lit } from '../../src/engine/parse/phrases.js';

test('a pattern that matches nothing returns the source itself', () => {
  const src = start('a + b <= 3');
  ok(sub(src, /zebra/g, () => []) === src);
});

test('a pattern that matches copies the text and keeps columns', () => {
  const src = start('a at most 3');
  const out = sub(src, /at most/g, m => [lit(src, '<=', m.index, m.index + m[0].length, false)]);
  ok(out !== src);
  eq(out.text, 'a <= 3');
  eq(out.from, [0, 1, 2, 2, 9, 10]);
  eq(out.to, [1, 2, 9, 9, 10, 11]);
  eq(src.text, 'a at most 3');
});

test('normalize leaves a plain line as it was written', () => {
  const out = normalize(start('2 x + y <= 10'));
  eq(out.text, '2 x + y <= 10');
  eq(out.from, Array.from({ length: 13 }, (_, i) => i));
});
