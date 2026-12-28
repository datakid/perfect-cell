import { FAMILIES } from '../gen/lp.mjs';
import { sheetOf } from './sheets.mjs';
import { TARGETS, ASPIRATIONS } from './targets.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';
import * as legacy from '../oracle/legacy.js';

const pause = () => new Promise(done => setTimeout(done, 20));
const timed = run => {
  const start = performance.now();
  const result = run();
  return { result, ms: performance.now() - start };
};
const body = document.querySelector('#table tbody');
const state = document.getElementById('state');
let met = 0;
let agreed = true;

for (const target of [...TARGETS, ...ASPIRATIONS]) {
  const problem = FAMILIES[target.family](...target.args);
  const text = sheetOf(problem);
  const times = [];
  let last;
  for (let i = 0; i < 3; i++) {
    const t = timed(() => solve(build(text)));
    times.push(t.ms);
    last = t.result;
    await pause();
    if (t.ms > 3000) break;
  }
  const ms = times.sort((a, b) => a - b)[times.length >> 1];
  const before = problem.n * problem.rows.length <= 40000 ? timed(() => legacy.solve(legacy.build(text))) : null;
  const same = !before || (before.result.status === last.status && Math.abs(before.result.f - last.f) <= 1e-6 * Math.max(1, Math.abs(last.f)));
  agreed = agreed && same;
  const allowed = before ? Math.max(1.25 * before.ms, before.ms + 100) : Infinity;
  const pass = last.status === 'optimal' && same && ms <= target.limit && ms <= allowed;
  if (pass) met++;
  const cells = [target.family, problem.n, problem.rows.length, Math.round(ms) + ' ms', target.limit + ' ms', last.trust, pass ? 'met' : 'not met'];
  const row = body.insertRow();
  cells.forEach(c => { row.insertCell().textContent = c; });
  row.lastChild.className = pass ? 'yes' : 'no';
  console.log(cells.join('  ') + '  original ' + (before ? Math.round(before.ms) + ' ms' : 'none') + '  same ' + same + '  ' + last.method + '  f ' + last.f);
  await pause();
}
state.textContent = met + ' of ' + (TARGETS.length + ASPIRATIONS.length) + ' met. ' + (agreed ? 'Every compared answer agrees with the original.' : 'An answer differs from the original.');
console.log(state.textContent);
