import { FAMILIES } from '../tests/gen/lp.mjs';
import { sheetOf } from '../tests/bench/sheets.mjs';
import { build } from '../src/engine/model/build.js';
import { sparseForm, boxOf, solveBoxed } from '../src/engine/solvers/lp/boxed.js';
import { solveKernel } from '../src/engine/solvers/lp/kernel.js';

const median = list => list.slice().sort((a, b) => a - b)[list.length >> 1];
for (const [family, rest] of [['cover', [500, 2000, 4]], ['randomSparse', [500, 2000, 6]], ['cover', [100, 300, 4]], ['randomSparse', [100, 400, 6]], ['planning', [125, 4]], ['transport', [25, 40]]]) {
  for (const seed of [1, 2, 3]) {
    const text = sheetOf(FAMILIES[family](seed, ...rest));
    const builds = [], solves = [];
    let r, form, box;
    for (let i = 0; i < 3; i++) {
      let t = performance.now();
      const M = build(text);
      builds.push(performance.now() - t);
      form = sparseForm(M);
      box = boxOf(form);
      t = performance.now();
      r = solveKernel(form, box);
      solves.push(performance.now() - t);
    }
    const old = solveBoxed(form, box);
    const same = old.status === r.status && (r.f === null || Math.abs(old.f - r.f) <= 1e-7 * (1 + Math.abs(r.f)));
    console.log(family + ' ' + rest.join('x') + ' seed ' + seed + ': build ' + median(builds).toFixed(0) + ', kernel ' + median(solves).toFixed(0) + ' ms, pivots ' + r.iterations + ', ' + r.status + ', dense solver ' + old.status + ', agree ' + same);
    await new Promise(done => setTimeout(done, 10));
  }
}
document.getElementById('state').textContent = 'Done';
