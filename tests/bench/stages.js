import { FAMILIES } from '../gen/lp.mjs';
import { sheetOf } from './sheets.mjs';
import { ASPIRATIONS } from './targets.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';
import { sparseForm, boxOf } from '../../src/engine/solvers/lp/boxed.js';
import { solveKernel } from '../../src/engine/solvers/lp/kernel.js';

const pause = () => new Promise(done => setTimeout(done, 20));
const middle = list => list.slice().sort((a, b) => a - b)[list.length >> 1];

for (const target of ASPIRATIONS) {
  const text = sheetOf(FAMILIES[target.family](...target.args));
  const seen = { build: [], sparseForm: [], solveKernel: [], whole: [] };
  const timed = (name, run) => {
    const start = performance.now();
    const result = run();
    seen[name].push(performance.now() - start);
    return result;
  };
  let steps = 0;
  let answer = null;
  for (let i = 0; i < 6; i++) {
    const M = timed('build', () => build(text));
    const form = timed('sparseForm', () => sparseForm(M));
    steps = timed('solveKernel', () => solveKernel(form, boxOf(form))).iterations;
    answer = timed('whole', () => solve(build(text)));
    await pause();
  }
  const cold = Math.round(seen.whole[0]);
  const parts = Object.entries(seen).map(([name, list]) => name + ' ' + Math.round(middle(list.slice(1))) + ' ms');
  console.log('STAGES ' + target.family + '  ' + parts.join('  ') + '  cold ' + cold + ' ms  iterations ' + steps + '  ' + answer.status + '  ' + answer.method + '  f ' + answer.f);
}
console.log('STAGES done ' + navigator.userAgent + ' cores ' + navigator.hardwareConcurrency);
