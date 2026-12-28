import { FAMILIES } from '../tests/gen/lp.mjs';
import { sheetOf } from '../tests/bench/sheets.mjs';
import { build } from '../src/engine/model/build.js';
import { solve } from '../src/engine/solve.js';
import { sparseForm, boxOf } from '../src/engine/solvers/lp/boxed.js';
import { solveKernel } from '../src/engine/solvers/lp/kernel.js';
import { statement } from '../src/engine/parse/statements.js';
import { residual } from '../src/engine/audit/residual.js';

const pause = () => new Promise(done => setTimeout(done, 20));
const median = list => list.slice().sort((a, b) => a - b)[list.length >> 1];

for (const [family, args] of [['cover', [1, 500, 2000, 4]], ['randomSparse', [1, 500, 2000, 6]]]) {
  const text = sheetOf(FAMILIES[family](...args));
  const stages = {};
  const time = (name, run) => {
    const start = performance.now();
    const result = run();
    (stages[name] ||= []).push(performance.now() - start);
    return result;
  };
  let last;
  for (let i = 0; i < 5; i++) {
    time('statements', () => text.split('\n').map(statement));
    const M = time('build', () => build(text));
    const form = time('form', () => sparseForm(M));
    const box = time('box', () => boxOf(form));
    last = time('kernel', () => solveKernel(form, box));
    time('run', () => M.run(last.x));
    time('residual', () => residual(M, last.x));
    time('solve', () => solve(M));
    await pause();
  }
  const parts = Object.entries(stages).map(([k, v]) => k + ' ' + median(v).toFixed(1) + ' (first ' + v[0].toFixed(1) + ')');
  console.log(family + ': ' + parts.join(', ') + ', status ' + last.status + ', pivots ' + last.iterations + ', f ' + last.f);
}
document.getElementById('state').textContent = 'Done';
