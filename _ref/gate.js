const load = async path => {
  try {
    return await import(path);
  } catch (e) {
    console.log('LOAD ' + path + ': ' + e.message);
    return null;
  }
};
const paths = ['../src/engine/model/build.js', '../src/engine/solve.js', '../src/data/judge.js', '../tests/reference/hp.mjs'];
const mods = {};
for (const p of paths) mods[p.split('/').pop()] = await load(p);
const { build } = mods['build.js'];
const { solve } = mods['solve.js'];
const { engineAdapter, evaluateCase } = mods['judge.js'];
const { value } = mods['hp.mjs'] || {};
const files = ['adv', 'draft', 'inf', 'lp', 'lpd', 'milp', 'nlp', 'qp', 'root', 'sens', 'sonnet-1', 'sonnet-3', 'sonnet-4', 'sonnet-a', 'trap', 'words'];
const cases = [];
for (const f of files) {
  const r = await fetch(new URL('corpus/' + f + '.json', import.meta.url));
  if (!r.ok) console.log('FETCH ' + f + ': ' + r.status);
  else cases.push(...await r.json());
}
const run = engineAdapter({ build, solve });
let passed = 0, warned = 0;
const bad = [], slow = [];
const from = performance.now();
for (const c of cases) {
  const start = performance.now();
  let r;
  try {
    r = evaluateCase(c, run.run(c.sheet), value);
  } catch (e) {
    r = { pass: false, reasons: ['threw ' + e.message] };
  }
  slow.push([performance.now() - start, c.id]);
  if (r.pass) passed++;
  else if (c.severity === 'warn' && r.trustOnly) warned++;
  else bad.push(c.id + ': ' + r.reasons.join('; '));
}
console.log('corpus ' + cases.length + ', passed ' + passed + ', warnings ' + warned + ', failed ' + bad.length + ', total ' + Math.round(performance.now() - from) + ' ms');
bad.slice(0, 30).forEach(t => console.log('CORPUS ' + t));
console.log('slowest ' + slow.sort((a, b) => b[0] - a[0]).slice(0, 8).map(([ms, id]) => id + ' ' + Math.round(ms)).join(', '));
document.getElementById('state').textContent = bad.length ? 'Failures ' + bad.length : 'All pass';
