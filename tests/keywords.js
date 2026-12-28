import { KEYWORDS } from '../src/data/keywords.js';
import { place } from '../src/ui/keywords.js';
import { build } from '../src/engine/model/build.js';
import { solve } from '../src/engine/solve.js';
import { engineAdapter, evaluateCase } from '../src/data/judge.js';
import { FN, CONST } from '../src/engine/constants.js';
import { unitSymbols } from '../src/engine/model/units.js';
import { FILES } from '../src/ui/selftest.js';

const failures = [];
const keys = KEYWORDS.flatMap(([, list]) => list);
const errorOf = text => {
  const M = build(text);
  return M.err >= 0 ? M.out[M.err].err : null;
};
for (const key of keys) {
  const error = errorOf(key[3]);
  if (error) failures.push('example ' + key[3] + ': ' + error);
  else solve(build(key[3]));
}
const labels = new Set(keys.map(k => k[2]));
for (const name of Object.keys(FN)) if (!name.includes('$') && !labels.has(name)) failures.push('function without a key: ' + name);
for (const name of Object.keys(CONST)) if (!labels.has(name)) failures.push('constant without a key: ' + name);
const same = new Set(['hr', 'days', 'weeks', '$', '€', '£']);
for (const name of unitSymbols()) if (!same.has(name) && !labels.has(name)) failures.push('unit without a key: ' + name);

const put = (value, label, a = value.length, b = a) => {
  const key = keys.find(k => k[0] === label);
  const p = place(value, a, b, key[1], key[2]);
  const text = value.slice(0, p.from) + p.text + value.slice(p.to);
  return text.slice(0, p.start) + '<' + text.slice(p.start, p.end) + '>' + text.slice(p.end);
};
const expected = [
  [put('', 'maximize'), 'maximize <>'],
  [put('a = 1', 'maximize'), 'a = 1\nmaximize <>'],
  [put('a = 1\n', 'maximize'), 'a = 1\nmaximize <>'],
  [put('', 'at least'), '<x> at least 10'],
  [put('price', 'at least'), 'price at least <10>'],
  [put('price ', 'between'), 'price between <0> and 10'],
  [put('maximize profit', 'by changing'), 'maximize profit by changing <>'],
  [put('a = ', 'sqrt'), 'a = sqrt(<>)'],
  [put('a = 9', 'sqrt', 4, 5), 'a = sqrt(9)<>'],
  [put('a = 5', 'kg'), 'a = 5 kg<>'],
  [put('a = 5', '%'), 'a = 5%<>'],
  [put('a = 5 # cost', 'kg'), 'a = 5 kg<> # cost'],
  [put('# title', 'at most'), '# title\n<x> at most 10'],
  [put('a = 5', '# note'), 'a = 5 # <>'],
  [put('x', 'in {…}'), 'x in {<1, 2, 5>}']
];
for (const [got, want] of expected) if (got !== want) failures.push('insert gave ' + JSON.stringify(got) + ', want ' + JSON.stringify(want));
console.log('keywords ' + keys.length + ', inserts ' + expected.length + ', failures ' + failures.length);
failures.forEach(f => console.log('FAIL ' + f));

const { value } = await import('./reference/hp.mjs');
const cases = (await Promise.all(FILES.map(async f => (await fetch(new URL('corpus/' + f + '.json', import.meta.url))).json()))).flat();
const run = engineAdapter({ build, solve });
let passed = 0;
let warned = 0;
const bad = [];
for (const c of cases) {
  let r;
  try {
    r = evaluateCase(c, run.run(c.sheet), value);
  } catch (e) {
    r = { pass: false, reasons: ['threw ' + e.message] };
  }
  if (r.pass) passed++;
  else if (c.severity === 'warn' && r.trustOnly) warned++;
  else bad.push(c.id + ': ' + r.reasons.join('; '));
}
console.log('corpus ' + cases.length + ', passed ' + passed + ', warnings ' + warned + ', failed ' + bad.length);
bad.slice(0, 20).forEach(t => console.log('CORPUS ' + t));
document.getElementById('state').textContent = failures.length + bad.length ? 'Failures: ' + (failures.length + bad.length) : 'All pass';
