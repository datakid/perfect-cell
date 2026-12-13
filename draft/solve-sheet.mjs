import { parseSheet } from './sheet.mjs';
import { polynomial } from './polynomial.mjs';
import { q, add, sub, neg, mul, decimal, cmp, div, qdot, toNumber, exactText } from './exact.mjs';
import { solveStandard } from './two-phase.mjs';
import { open, tighten, solveOpen } from './strict.mjs';
import { integerSearch } from './integer.mjs';
import { auditPoint } from './audit.mjs';
import { solveQuadraticSheet } from './solve-quadratic.mjs';
import { solveGlobalSheet } from './global.mjs';
import { solveRootSheet } from './solve-roots.mjs';

const zero = q(0n), one = q(1n), minusOne = q(-1n);
const constant = '[]';
const textOf = v => v ? exactText(v) : null;

export function standardize(model, spend = () => true) {
  const definitions = new Map(model.definitions.map(d => [d.name, d.expression]));
  const collect = node => polynomial(node, { maxDegree: 1, definition: name => definitions.get(name), spend });
  const goal = model.objective ? collect(model.objective.expression) : new Map([[constant,zero]]);
  if (!goal) return null;
  const rows = [], integers = new Set(model.integers);
  for (const relation of model.rules) {
    const a = collect(relation.left), b = collect(relation.right);
    if (!a || !b) return null;
    const coefficients = new Map(a);
    for (const [key,v] of b) coefficients.set(key,sub(coefficients.get(key) ?? zero,v));
    rows.push(tighten({...relation,coefficients},integers));
  }
  const width = model.unknowns.length * 2;
  const keys = model.unknowns.map(name => JSON.stringify([name]));
  const linear = map => keys.flatMap(key => {
    const v = map.get(key) ?? zero;
    return [v,v.n ? neg(v) : zero];
  });
  const A = rows.map(({coefficients,op},i) => {
    const row = linear(coefficients).concat(Array(rows.length).fill(zero));
    if (op !== '=') row[width+i] = op.startsWith('<') ? one : minusOne;
    return row;
  });
  const b = rows.map(({coefficients}) => neg(coefficients.get(constant) ?? zero));
  const direction = model.objective?.direction === 'min' ? minusOne : one;
  const c = linear(goal).map(v => mul(v,direction)).concat(rows.map(() => zero));
  return {A,b,c,goal,width,rows,direction,linear};
}

function conflict(lp, result, limits) {
  let lines = new Set(lp.rows.filter((_,i) => result.y[i].n).map(row => row.line));
  const subset = (_,i) => lines.has(lp.rows[i].line);
  const check = solveStandard(lp.A.filter(subset),lp.b.filter(subset),lp.c.map(() => zero),{...limits,sensitivity:false,workLimit:limits.workLimit-result.work});
  result.work += check.work;
  if (check.kind !== 'infeasible') return null;
  let irreducible = true;
  for (const line of lines) {
    const keep = (_,i) => lines.has(lp.rows[i].line) && lp.rows[i].line !== line;
    const trial = solveStandard(lp.A.filter(keep),lp.b.filter(keep),lp.c.map(() => zero),{...limits,workLimit:limits.workLimit-result.work});
    result.work += trial.work;
    if (trial.kind === 'infeasible') lines.delete(line);
    if (trial.kind === 'inconclusive') { irreducible = false; break; }
  }
  return {lines:[...lines].sort((a,b) => a-b),irreducible};
}

function findFix(model,lp,lines,result,limits) {
  let best = null;
  const absolute = x => x.n < 0n ? neg(x) : x;
  for (const line of lines) {
    const source = model.lines[line];
    const match = /([<>]=\s*)([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(\s*(?:(?:#|\/\/).*)?)$/i.exec(source);
    if (!match) continue;
    const index = lp.rows.findLastIndex(row => row.line === line);
    const sign = match[1][0] === '<' ? one : minusOne;
    if (lp.rows[index].op !== match[1].trim()) continue;
    const left = () => limits.workLimit-result.work;
    if (left() < lp.A.length * lp.c.length) break;
    const matrix = lp.A.map((row,i) => [...row,i === index ? neg(sign) : zero]);
    const trial = solveStandard(matrix,lp.b,[...lp.c.map(() => zero),minusOne],{...limits,sensitivity:false,workLimit:left()});
    result.work += trial.work;
    if (trial.kind !== 'optimal' || !trial.x.at(-1).n || !left()) continue;
    const original = decimal(match[2]);
    const shift = trial.x.at(-1);
    const score = div(shift,original.n ? absolute(original) : one);
    if (best && cmp(score,best.score) >= 0) continue;
    const replacement = exactText(add(original,mul(sign,shift)));
    const after = source.slice(0,match.index)+match[1]+replacement+match[3];
    const edited = model.lines.slice();
    edited[line] = after;
    const replay = solveSheet(edited.join('\n'),{...limits,explain:false,sensitivity:false,workLimit:left()});
    result.work += replay.work ?? left();
    if (replay.kind === 'optimal' && replay.audit?.ok) best = {score,fix:{line,before:source,after}};
  }
  return best?.fix;
}

function liftIntegers(model) {
  const whole = new Set(model.integers);
  model.definitions = model.definitions.filter(d => {
    if (!whole.has(d.name)) return true;
    model.unknowns.push(d.name);
    model.rules.push({line:d.line,left:d.left,right:d.expression,op:'='});
    return false;
  });
}

function solve(model, {workLimit,nodeLimit,maxBits,explain,sensitivity}) {
  const {diagnostics} = model;
  if (diagnostics.some(d => d.severity === 'error')) return {kind:'parse-error',diagnostics};
  liftIntegers(model);
  if (model.unknowns.length > 500 || model.rules.length > 2000) return {kind:'inconclusive',diagnostics,reason:'Problem size limit reached.'};
  let work = 0;
  const spend = k => {
    if (k > workLimit-work) throw new RangeError('Work limit reached');
    work += k;
    return true;
  };
  const lp = standardize(model,spend);
  const limits = {workLimit:workLimit-work,nodeLimit,maxBits,sensitivity};
  if (!lp) {
    if (model.tolerance !== null) return {kind:'unsupported',diagnostics,reason:'Custom tolerances require the affine path.'};
    const budget = {workLimit:Math.min(20000,limits.workLimit)};
    const alternate = model.objective ? (solveQuadraticSheet(model,limits) ?? solveGlobalSheet(model,budget)) : solveRootSheet(model,budget);
    if (alternate?.audit && !alternate.audit.ok) return {kind:'inconclusive',diagnostics,audit:alternate.audit,reason:'Candidate failed source audit.'};
    return alternate ?? {kind:'unsupported',diagnostics,reason:'Expected an affine sheet, convex quadratic goal, bounded arithmetic objective or bounded square root system.'};
  }
  const slots = model.integers.map(n => model.unknowns.indexOf(n));
  const strict = lp.rows.some(open);
  if (strict && slots.length) return {kind:'unsupported',diagnostics,reason:'Strict mixed-integer rows with continuous terms require an open-domain search.'};
  const result = strict ? solveOpen(lp,limits) : slots.length ? integerSearch(lp,slots,limits) : solveStandard(lp.A,lp.b,lp.c,limits);
  const out = {kind:result.kind,diagnostics};
  for (const key of ['nodes','pivots','bound','gap','goal','reason']) if (result[key] !== undefined) out[key] = result[key];
  if (explain && !strict && !slots.length && result.kind === 'infeasible' && result.y) {
    const group = conflict(lp,result,{...limits,sensitivity:false});
    if (group) out.conflict = group;
    if (group?.irreducible) {
      const fix = findFix(model,lp,group.lines,result,limits);
      if (fix) out.fix = fix;
    }
  }
  if (!strict && !slots.length && result.kind !== 'inconclusive') {
    out.certificate = {kind:result.kind};
    for (const key of ['x','y','ray']) if (result[key]) out.certificate[key] = result[key].map(exactText);
  }
  spend(result.work);
  out.work = work;
  const vector = result.x ?? result.incumbent?.x;
  if (!vector) return out;
  const values = new Map(model.unknowns.map((name,i) => [name,sub(vector[i*2],vector[i*2+1])]));
  const goal = model.objective && result.kind !== 'unbounded' ? add(lp.goal.get(constant) ?? zero,mul(lp.direction,qdot(lp.c,vector))) : null;
  const tol = model.tolerance;
  const audit = auditPoint({definitions:model.definitions,constraints:model.rules,integerNames:model.integers,objective:model.objective?.expression},[...values].map(([n,v]) => [n,toNumber(v)]),tol === null ? {} : {feasibility:tol,integrality:10*tol});
  const expected = goal ? toNumber(goal) : null;
  if (goal && (!Number.isFinite(expected) || Math.abs(expected-audit.objective) > (tol ?? 1e-6)*Math.max(1,Math.abs(expected)))) {
    audit.ok = false;
    audit.violations.push({kind:'objective-mismatch',target:model.objective.line,expected:exactText(goal)});
  }
  if (!audit.ok) return {kind:'inconclusive',diagnostics,work,audit,reason:'The independently evaluated source point failed the numeric audit.'};
  const rational = expression => {
    const p = polynomial(expression,{maxDegree:1,definition:name => model.definitions.find(d => d.name === name)?.expression,spend});
    if (!p) return null;
    return [...values].reduce((sum,[name,v]) => add(sum,mul(v,p.get(JSON.stringify([name])) ?? zero)),p.get(constant) ?? zero);
  };
  const names = [...values].filter(([name]) => !name.startsWith('$choice:')).map(([name,v]) => ({name,value:exactText(v)}));
  const definitions = model.definitions.map(d => ({line:d.line,name:d.name,value:textOf(rational(d.expression))}));
  const displays = model.displays.map(d => ({line:d.line,value:textOf(rational(d.expression))}));
  if (result.kind === 'optimal' && result.y && sensitivity) out.rows = lp.rows.map((row,i) => {
    const range = result.ranges?.[i];
    let price = null;
    if (range && workLimit-work > lp.A.length*lp.c.length) {
      const step = range.upper?.n === 0n ? (range.lower ? mul(range.lower,q(1n,2n)) : minusOne) : (range.upper ? mul(range.upper,q(1n,2n)) : one);
      if (step.n) {
        const rhs = lp.b.slice();
        rhs[i] = add(rhs[i],step);
        const probe = solveStandard(lp.A,rhs,lp.c,{maxBits,workLimit:workLimit-work});
        spend(probe.work);
        const predicted = add(qdot(lp.c,vector),mul(result.y[i],step));
        if (probe.kind === 'optimal' && !cmp(predicted,qdot(lp.c,probe.x))) price = exactText(mul(result.y[i],lp.direction));
      }
    }
    return {line:row.line,slack:exactText(vector[lp.width+i]),price,delta:range ? [textOf(range.lower),textOf(range.upper)] : null};
  });
  return {...out,names,definitions,displays,goal:textOf(goal),audit,work};
}

export function solveSheet(text,{workLimit=1000000,nodeLimit=128,maxBits=2048,explain=true,sensitivity=true}={}) {
  if (![workLimit,nodeLimit,maxBits].every(v => Number.isSafeInteger(v) && v > 0)) throw new RangeError('Invalid work limits');
  let model;
  try {
    model = parseSheet(text);
    workLimit = Math.min(workLimit,model.budget ?? workLimit);
    const answer = solve(model,{workLimit,nodeLimit,maxBits,explain,sensitivity});
    if (model.budget !== null) answer.budget = workLimit;
    if (answer.kind === 'inconclusive' && answer.work >= workLimit) answer.reason ??= 'Work limit reached. Any candidate is partial.';
    return answer;
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return {kind:'inconclusive',diagnostics:model?.diagnostics ?? [],reason:error.message,...(model?.budget != null ? {budget:workLimit} : {})};
  }
}
