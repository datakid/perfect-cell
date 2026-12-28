import { rng } from '../tests/gen/lp.mjs';
import { build } from '../src/engine/model/build.js';
import { solve } from '../src/engine/solve.js';
import { linear } from '../src/engine/solvers/lp/tableau.js';
import { exactProblem, objectiveStep } from '../src/engine/solvers/lp/exact.js';
import { Q } from '../src/engine/num/rational.js';
import { milp } from '../src/engine/solvers/milp.js';

for (const [n, m] of [[12, 3], [16, 4], [20, 5], [25, 5]]) {
  for (const seed of [1, 2]) {
    const r = rng(seed * 100 + n);
    const int = (a, b) => a + Math.floor(r() * (b - a + 1));
    const names = Array.from({ length: n }, (_, j) => 'x' + (j + 1));
    const rules = Array.from({ length: m }, () => {
      const a = names.map(() => int(10, 99));
      return a.map((v, j) => v + ' ' + names[j]).join(' + ') + ' <= ' + Math.floor(a.reduce((s, v) => s + v, 0) / 2);
    });
    const text = [names.join(', ') + ' are whole', ...names.map(v => v + ' between 0 and 1'), ...rules, 'maximize ' + names.map(v => int(10, 99) + ' ' + v).join(' + ')].join('\n');
    const M = build(text);
    const L = linear(M);
    const p = exactProblem(M);
    const at = p.c.findIndex(v => !Q.isZero(v));
    const step = Math.abs(Q.toNumber(objectiveStep(p, M.ints)) * L.c[at] / Q.toNumber(p.c[at]));
    let t = performance.now();
    const R = { work: 0, nodes: 0, stopped: null };
    const old = milp(L, M.ints, R, M.tol, step, false);
    const before = performance.now() - t;
    const f = old ? M.obj.f(M.run(old.x)) : null;
    t = performance.now();
    const now = solve(M);
    console.log(n + 'x' + m + ' seed ' + seed + ': before ' + (old ? f + (old.cut ? ' cut' : ' finished') : 'none') + ' ' + before.toFixed(0) + ' ms | now ' + now.f + ' ' + now.trust + ' ' + (performance.now() - t).toFixed(0) + ' ms, nodes ' + now.nodes + ' | ' + now.notes.map(k => k.text).join(' '));
    await new Promise(done => setTimeout(done, 10));
  }
}
document.getElementById('state').textContent = 'Done';
