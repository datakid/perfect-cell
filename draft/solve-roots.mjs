import { q, div, neg, sub } from './exact.mjs';
import { polynomial } from './polynomial.mjs';
import { isolateRoots } from './roots.mjs';

const zero = q(0n), constant = '[]', limit = 1n << 53n;
const exactNumber = ({ n, d }) => n < -limit || n > limit || d > limit || (d & (d - 1n)) !== 0n ? null : Number(n) / Number(d);
export function boxDomain(model, workLimit) {
  if (model.integers.length || !model.unknowns.length || model.unknowns.length > 6) return null;
  const defs = new Map(model.definitions.map(d => [d.name, d.expression]));
  const definition = name => defs.get(name);
  const bounds = new Map(model.unknowns.map(n => [n, [-Infinity, Infinity]]));
  const equations = [];
  let work = 0;
  const spend = n => work + n <= workLimit ? (work += n, true) : false;
  for (const r of model.rules) {
    if (r.op === '=') {
      equations.push({ kind: 'binary', op: '-', left: r.left, right: r.right });
      continue;
    }
    if (r.op !== '<=' && r.op !== '>=') return null;
    const l = polynomial(r.left, { maxDegree: 1, definition, spend });
    const h = polynomial(r.right, { maxDegree: 1, definition, spend });
    if (!l || !h) return null;
    const keys = new Set([...l.keys(), ...h.keys()]);
    const coeff = k => sub(l.get(k) ?? zero, h.get(k) ?? zero);
    const slots = [...keys].filter(k => k !== constant && coeff(k).n !== 0n);
    if (slots.length !== 1) return null;
    const k = slots[0], name = JSON.parse(k)[0], slot = bounds.get(name), slope = coeff(k);
    const value = exactNumber(div(neg(coeff(constant)), slope));
    if (!slot || value === null) return null;
    if ((slope.n > 0n) === (r.op === '<=')) slot[1] = Math.min(slot[1], value);
    else slot[0] = Math.max(slot[0], value);
  }
  const box = model.unknowns.map(n => bounds.get(n));
  if (box.some(([l, h]) => !Number.isFinite(l) || !Number.isFinite(h) || l > h)) return null;
  return {box,equations,definition,work};
}

export function solveRootSheet(model, { workLimit = 20_000 } = {}) {
  if (model.objective) return null;
  const domain = boxDomain(model,workLimit);
  if (!domain || domain.equations.length !== domain.box.length) return null;
  const {box,equations,definition} = domain;
  let work = domain.work;
  const spend = n => work + n <= workLimit ? (work += n, true) : false;
  const result = isolateRoots(equations, model.unknowns, box, { definition, spend: () => spend(2 + box.length * box.length) });
  return { kind: 'root-search', diagnostics: model.diagnostics, variables: model.unknowns, box, ...result, work };
}
