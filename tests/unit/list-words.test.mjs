import { test, ok, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const run = text => solve(build(text));
const words = R => R.notes.map(n => n.text).join(' ');

test('a list sheet with a numeric answer words the search for a list', () => {
  for (const text of ['x in {-3,-1,4}\nminimize x^2', 'x in {-2,3}\nmaximize sin(x)', 'x in {1,2,3}\nx*x = 5']) {
    const t = words(run(text));
    ok(/listed values|in the list/.test(t), text + ': ' + t);
    eq(/whole number/i.test(t), false, text);
  }
});

test('a sheet with its own whole number keeps the whole-number wording', () => {
  ok(/Whole numbers/.test(words(run('x in {1,2,3}\nn is whole\nn <= x^2\nmaximize n - x'))), 'mixed sheet');
});

test('the generated names and rules of a list never reach the sensitivity', () => {
  for (const text of ['x in {5}\nmaximize x', 'x in {2}\ny <= x\nmaximize y', 'a = 2\nx in {5}\ny <= a*x\ny >= 0\nmaximize y']) {
    const R = run(text);
    eq(/\$\d/.test(JSON.stringify(R.sensitivity)), false, text);
    for (const r of R.sensitivity?.rules ?? []) eq(text.split('\n')[r.line].includes(' in {'), false, text);
  }
  eq(run('x in {2}\ny <= x\nmaximize y').sensitivity.rules.length, 1);
});
