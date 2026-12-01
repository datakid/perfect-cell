import { parseSheet } from './sheet.mjs';
import { polynomial } from './polynomial.mjs';
import { q, add, sub, neg, mul, cmp, qdot } from './exact.mjs';
import { solveStandard } from './two-phase.mjs';
import { auditPoint } from './audit.mjs';
import { solveQuadraticSheet } from './solve-quadratic.mjs';
import { solveRootSheet } from './solve-roots.mjs';

const zero = q(0n), one = q(1n), minusOne = q(-1n);
const constant = JSON.stringify([]);
const exactText = v => v.d === 1n ? String(v.n) : `${v.n}/${v.d}`;
function approximate({ n, d }) {
  if (n === 0n) return 0;
  const a = n < 0n ? -n : n;
  const shiftA = Math.max(0, a.toString(2).length - 53), shiftD = Math.max(0, d.toString(2).length - 53);
  return (n < 0n ? -1 : 1) * (Number(a >> BigInt(shiftA)) / Number(d >> BigInt(shiftD))) * 2 ** (shiftA - shiftD);
}
const floor = v => v.n / v.d - (v.n < 0n && v.n % v.d !== 0n ? 1n : 0n);
const difference = (left, right) => {
  const result = new Map(left);
  for (const [key, value] of right) result.set(key, sub(result.get(key) ?? zero, value));
  return result;
};

export function standardize(model, spend) {
  const definitions = new Map(model.definitions.map(d => [d.name, d.expression]));
  const collect = node => polynomial(node, { maxDegree: 1, definition: name => definitions.get(name), spend });
  const goal = model.objective ? collect(model.objective.expression) : new Map([[constant, zero]]);
  if (!goal) return null;
  const rows = [];
  for (const relation of model.rules) {
    if (relation.op === '<' || relation.op === '>') return null;
    const a = collect(relation.left), b = collect(relation.right);
    if (!a || !b) return null;
    rows.push({ ...relation, coefficients: difference(a, b) });
  }
  const width = model.unknowns.length * 2;
  const linear = map => model.unknowns.flatMap(name => {
    const v = map.get(JSON.stringify([name])) ?? zero;
    return [v, neg(v)];
  });
  const sides = rows.map(row => row.op === '=' ? zero : row.op === '<=' ? one : minusOne);
  const A = rows.map(({ coefficients }, i) => [...linear(coefficients), ...rows.map((_, j) => i === j ? sides[i] : zero)]);
  const b = rows.map(({ coefficients }) => neg(coefficients.get(constant) ?? zero));
  const direction = model.objective?.direction === 'min' ? minusOne : one;
  const c = [...linear(goal).map(v => mul(v, direction)), ...rows.map(() => zero)];
  return { A, b, c, goal, width, rows, direction, linear };
}

function integerSearch(LP, integerSlots, limits) {
  let remaining = limits.workLimit, incumbent = null, nodes = 0;
  const stack = [[]];
  while (stack.length && remaining > 0 && nodes < limits.nodeLimit) {
    const bounds = stack.pop(), slack = bounds.length;
    const A = LP.A.map(row => [...row, ...Array(slack).fill(zero)]);
    const b = [...LP.b], c = [...LP.c, ...Array(slack).fill(zero)];
    for (let k = 0; k < slack; k++) {
      const { slot, sign, value } = bounds[k];
      const row = Array(c.length).fill(zero);
      row[2 * slot] = sign; row[2 * slot + 1] = neg(sign); row[LP.c.length + k] = one;
      A.push(row); b.push(value);
    }
    const r = solveStandard(A, b, c, { workLimit: remaining, maxBits: limits.maxBits });
    remaining -= Math.max(1, r.work); nodes++;
    if (r.kind === 'infeasible') continue;
    if (r.kind !== 'optimal') return { kind: 'inconclusive', incumbent, nodes };
    const value = qdot(c, r.x);
    if (incumbent && cmp(value, incumbent.value) <= 0) continue;
    const slot = integerSlots.find(j => sub(r.x[2 * j], r.x[2 * j + 1]).d !== 1n);
    if (slot === undefined) { incumbent = { x: r.x, value }; continue; }
    const f = floor(sub(r.x[2 * slot], r.x[2 * slot + 1]));
    stack.push([...bounds, { slot, sign: minusOne, value: q(-f - 1n) }], [...bounds, { slot, sign: one, value: q(f) }]);
  }
  return { kind: stack.length ? 'inconclusive' : incumbent ? 'integer-candidate' : 'no-integer-candidate', incumbent, nodes };
}

export function solveSheet(text, { workLimit = 1_000_000, nodeLimit = 128, maxBits = 2048 } = {}) {
  if (!Number.isSafeInteger(workLimit) || workLimit < 1 || !Number.isSafeInteger(nodeLimit) || nodeLimit < 1) throw new RangeError('Invalid work limits');
  const model = parseSheet(text), { diagnostics } = model;
  if (diagnostics.some(d => d.severity === 'error')) return { kind: 'parse-error', diagnostics };
  if (model.integers.some(n => !model.unknowns.includes(n))) return { kind: 'unsupported', diagnostics, reason: 'Whole-number definitions are not supported in this draft.' };
  if (model.tolerance !== null) return { kind: 'unsupported', diagnostics, reason: 'Explicit tolerance requires the contracted numeric policy.' };
  if (model.unknowns.length > 128 || model.rules.length > 256) return { kind: 'inconclusive', diagnostics, reason: 'Draft problem size limit reached.' };
  let normalization = 0;
  let lp;
  try { lp = standardize(model, k => (normalization += k) <= workLimit); }
  catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { kind: 'inconclusive', diagnostics, reason: error.message };
  }
  if (!lp) {
    const left = Math.max(0, workLimit - normalization);
    try {
      const alternate = model.objective ? solveQuadraticSheet(model, { workLimit: left, maxBits }) : solveRootSheet(model, { workLimit: Math.min(20_000, left) });
      return alternate ?? { kind: 'unsupported', diagnostics, reason: 'This draft accepts affine sheets, small convex quadratic goals, and square arithmetic root systems with explicit box bounds.' };
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      return { kind: 'inconclusive', diagnostics, reason: error.message };
    }
  }
  const limits = { workLimit: Math.max(0, workLimit - normalization), nodeLimit, maxBits };
  const integerSlots = model.integers.map(n => model.unknowns.indexOf(n));
  const result = integerSlots.length ? integerSearch(lp, integerSlots, limits) : solveStandard(lp.A, lp.b, lp.c, limits);
  const vector = result.x ?? result.incumbent?.x;
  if (!vector) return { kind: result.kind, diagnostics, work: result.work, nodes: result.nodes };
  const values = new Map(model.unknowns.map((name, i) => [name, sub(vector[i * 2], vector[i * 2 + 1])]));
  const rational = expression => {
    const p = polynomial(expression, { maxDegree: 1, definition: name => model.definitions.find(d => d.name === name)?.expression, spend: k => (normalization += k) <= workLimit });
    if (!p) return null;
    return [...values].reduce((sum, [name, v]) => add(sum, mul(v, p.get(JSON.stringify([name])) ?? zero)), p.get(constant) ?? zero);
  };
  const goal = model.objective ? rational(model.objective.expression) : null;
  const audit = auditPoint({ definitions: model.definitions, constraints: model.rules, integerNames: model.integers, objective: model.objective?.expression }, [...values].map(([n, v]) => [n, approximate(v)]));
  const names = [...values].map(([name, value]) => ({ name, value: exactText(value) }));
  const definitions = model.definitions.map(d => {
    const v = rational(d.expression);
    return { line: d.line, name: d.name, value: v ? exactText(v) : null };
  });
  const displays = model.displays.map(d => {
    const v = rational(d.expression);
    return { line: d.line, value: v ? exactText(v) : null };
  });
  return { kind: result.kind, diagnostics, names, definitions, displays, goal: goal ? exactText(goal) : null, audit, work: result.work, nodes: result.nodes };
}
