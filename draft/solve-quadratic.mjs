import { q, neg, mul, add, sub, qdot, toNumber, exactText as text } from './exact.mjs';
import { auditPoint } from './audit.mjs';
import { polynomial } from './polynomial.mjs';
import { isPSD, fitActiveSet, checkKKT } from './quadratic.mjs';

const zero = q(0n), two = q(2n), half = q(1n, 2n);
const key = names => JSON.stringify(names);
const scalar = key([]);
export function solveQuadraticSheet(model, { workLimit = 500_000, maxBits = 2048 } = {}) {
  if (!model.objective || model.integers.length || model.rules.some(r => r.op === '<' || r.op === '>') || model.unknowns.length > 12) return null;
  let work = 0;
  const spend = cost => work + cost <= workLimit ? (work += cost, true) : false;
  const defs = new Map(model.definitions.map(d => [d.name, d.expression]));
  const decode = (node, maxDegree) => polynomial(node, { maxDegree, spend, definition: name => defs.get(name) });
  const coeffs = decode(model.objective.expression, 2);
  if (!coeffs || ![...coeffs.keys()].some(k => JSON.parse(k).length === 2 && coeffs.get(k).n !== 0n)) return null;
  const rulePolys = [];
  for (const rule of model.rules) {
    const l = decode(rule.left, 1), r = decode(rule.right, 1);
    if (!l || !r) return null;
    rulePolys.push({ rule, l, r });
  }
  const used = new Set();
  for (const p of [coeffs, ...rulePolys.flatMap(({ l, r }) => [l, r])]) for (const [k, v] of p) if (v.n !== 0n) JSON.parse(k).forEach(n => used.add(n));
  const names = model.unknowns.filter(n => used.has(n)), idle = model.unknowns.filter(n => !used.has(n));
  const orient = model.objective.direction === 'max' ? neg : x => x;
  const H = names.map((a, i) => names.map((b, j) => {
    const x = orient(coeffs.get(key([a, b].sort())) ?? zero);
    return i === j ? mul(two, x) : x;
  }));
  if (isPSD(H, spend) !== true) return null;
  const c = names.map(n => orient(coeffs.get(key([n])) ?? zero));
  const A = [], b = [], G = [], h = [];
  for (const { rule, l, r } of rulePolys) {
    const difference = k => sub(l.get(k) ?? zero, r.get(k) ?? zero);
    const row = names.map(name => difference(key([name]))), rhs = neg(difference(scalar));
    if (rule.op === '=') { A.push(row); b.push(rhs); }
    else if (rule.op === '<=') { G.push(row); h.push(rhs); }
    else if (rule.op === '>=') { G.push(row.map(neg)); h.push(neg(rhs)); }
    else return null;
  }
  const qp = { H, c, A, b, G, h }, maxActive = Math.min(G.length, names.length - A.length);
  let budgetHit = false;
  function examine(active, start) {
    if (!spend(1)) { budgetHit = true; return null; }
    const candidate = fitActiveSet(qp, active, { maxBits, spend });
    if (candidate && checkKKT(qp, candidate, spend)) return candidate;
    if (active.length >= maxActive) return null;
    for (let i = start; i < G.length && !budgetHit; i++) {
      const result = examine([...active, i], i + 1);
      if (result) return result;
    }
    return null;
  }
  const candidate = examine([], 0);
  if (!candidate) return { kind: 'inconclusive', work, diagnostics: model.diagnostics, reason: 'No convex quadratic KKT certificate was found.' };
  const x = candidate.x;
  const objective = add(orient(add(mul(half, qdot(H.map(row => qdot(row, x)), x)), qdot(c, x))), coeffs.get(scalar) ?? zero);
  const audit = auditPoint({ definitions: model.definitions, constraints: model.rules, objective: model.objective.expression }, [...names.map((name, i) => [name, toNumber(x[i])]), ...idle.map(name => [name, 0])]);
  return { kind: 'quadratic-candidate', names: [...names.map((name, i) => ({ name, value: text(x[i]) })), ...idle.map(name => ({ name, value: null }))], goal: text(objective), audit, work, diagnostics: model.diagnostics };
}
