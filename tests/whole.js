import { rng } from './gen/lp.mjs';
import { build } from '../src/engine/model/build.js';
import { exactProblem } from '../src/engine/solvers/lp/exact.js';
import { linear } from '../src/engine/solvers/lp/tableau.js';
import { wholeRows } from '../src/engine/solvers/lp/cuts.js';
import { bestBound, withCuts } from '../src/engine/solvers/best-bound.js';

const tol = { feas: 1e-7, whole: 1e-6 };
const fresh = () => ({ work: 0, nodes: 0, stopped: null });
const failures = [];
let sheets = 0;
let feasible = 0;
let cutCount = 0;
let nodesWith = 0;
let nodesWithout = 0;

const make = seed => {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(2, 4);
  const names = ['a', 'b', 'c', 'd'].slice(0, n);
  const tops = names.map(() => int(2, 7));
  const goal = names.map(() => int(1, 15));
  const most = r() < 0.6;
  const rules = Array.from({ length: int(1, 3) }, () => {
    const a = names.map(() => int(r() < 0.2 ? -4 : 1, 9));
    const reach = a.reduce((s, v, j) => s + Math.max(0, v) * tops[j], 0);
    return { a, op: r() < 0.1 ? '=' : most ? '<=' : '>=', b: int(1, Math.max(1, Math.floor(reach * 0.8))) + (r() < 0.2 ? 0.5 : 0) };
  });
  const sum = a => a.map((v, j) => '(' + v + ') * ' + names[j]).join(' + ');
  const sheet = [names.join(', ') + ' are whole', ...names.map((v, j) => v + ' between 0 and ' + tops[j]), ...rules.map(k => sum(k.a) + ' ' + k.op + ' ' + k.b), (most ? 'maximize ' : 'minimize ') + sum(goal)].join('\n');
  return { n, tops, goal, most, rules, sheet };
};

const every = ({ n, tops, goal, most, rules }) => {
  const points = [];
  let best = null;
  const x = Array(n).fill(0);
  const go = j => {
    if (j === n) {
      const ok = rules.every(k => {
        const s = k.a.reduce((t, v, i) => t + v * x[i], 0);
        return k.op === '=' ? s === k.b : k.op === '<=' ? s <= k.b : s >= k.b;
      });
      if (!ok) return;
      points.push(x.slice());
      const f = goal.reduce((t, v, i) => t + v * x[i], 0);
      if (best === null || (most ? f > best : f < best)) best = f;
      return;
    }
    for (x[j] = 0; x[j] <= tops[j]; x[j]++) go(j + 1);
    x[j] = 0;
  };
  go(0);
  return { points, best };
};

for (let seed = 1; seed <= 400; seed++) {
  const problem = make(seed);
  const truth = every(problem);
  const M = build(problem.sheet);
  const L = linear(M);
  const rows = wholeRows(exactProblem(M), M.ints);
  if (!rows) {
    failures.push(seed + ': no rows');
    continue;
  }
  sheets++;
  if (truth.points.length) feasible++;
  const { cuts } = withCuts(L, rows, fresh(), tol);
  cutCount += cuts.length;
  for (const cut of cuts) {
    const lost = truth.points.find(p => cut.a.reduce((s, v, j) => s + v * BigInt(p[j]), 0n) > cut.b.n);
    if (lost) failures.push(seed + ': cut ' + cut.a.join(' ') + ' <= ' + cut.b.n + ' removes ' + lost.join(' '));
  }
  for (const use of [rows, null]) {
    const R = fresh();
    const got = bestBound(L, M.ints, R, tol, 0, null, use);
    if (use) nodesWith += R.nodes;
    else nodesWithout += R.nodes;
    const kind = use ? 'cuts' : 'plain';
    if (!got) failures.push(seed + ' ' + kind + ': no answer');
    else if (truth.best === null) {
      if (got.status !== 'infeasible') failures.push(seed + ' ' + kind + ': ' + got.status + ', want infeasible');
    } else if (got.status !== 'optimal') failures.push(seed + ' ' + kind + ': ' + got.status + ', want ' + truth.best);
    else {
      const f = problem.goal.reduce((s, v, j) => s + v * got.x[j], 0);
      const inside = truth.points.some(p => p.every((v, j) => v === got.x[j]));
      if (f !== truth.best || !inside) failures.push(seed + ' ' + kind + ': ' + f + ', want ' + truth.best);
    }
  }
}
console.log('whole sheets ' + sheets + ', feasible ' + feasible + ', cuts ' + cutCount + ', nodes with cuts ' + nodesWith + ', without ' + nodesWithout + ', failures ' + failures.length);
failures.slice(0, 20).forEach(f => console.log('FAIL ' + f));
document.getElementById('state').textContent = failures.length ? 'Failures: ' + failures.length : 'All pass';
