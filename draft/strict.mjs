import { q, gcd, add, mul, qdot, exactText } from './exact.mjs';
import { solveStandard } from './two-phase.mjs';

const zero = q(0n), one = q(1n);
export const open = row => row.op === '<' || row.op === '>';

export function tighten(row, integers) {
  if (!open(row)) return row;
  let denominator = 1n;
  for (const [key,v] of row.coefficients) {
    if (!v.n) continue;
    if (key !== '[]' && !integers.has(JSON.parse(key)[0])) return row;
    denominator = denominator / gcd(denominator,v.d) * v.d;
    if (denominator.toString(2).length > 4096) throw new RangeError('Strict row exceeds rational budget');
  }
  const coefficients = new Map(row.coefficients);
  coefficients.set('[]', add(coefficients.get('[]') ?? zero,q(row.op === '<' ? 1n : -1n,denominator)));
  return {...row, op:row.op+'=', coefficients, tightened:true};
}

export function solveOpen(lp, limits) {
  let work = 0;
  const solve = (A,b,c) => {
    const result = solveStandard(A,b,c,{...limits,workLimit:limits.workLimit-work});
    work += result.work;
    return result;
  };
  const {A,b,c,rows} = lp;
  const margin = target => {
    const M = A.map((row,i) => [...row,open(rows[i]) ? row[lp.width+i] : zero,zero]);
    const rhs = [...b,one];
    const cost = c.map(() => zero);
    M.push([...cost,one,one]);
    if (target) { M.push([...c,zero,zero]); rhs.push(target); }
    return solve(M,rhs,[...cost,one,zero]);
  };
  const project = x => {
    const point = x.slice(0,c.length);
    rows.forEach((row,i) => { if (open(row)) point[lp.width+i] = add(point[lp.width+i],x[c.length]); });
    return point;
  };
  const interior = margin(null);
  if (interior.kind !== 'optimal') return {kind:interior.kind,work};
  if (!interior.x[c.length].n) return {kind:'infeasible',work};
  const closure = solve(A,b,c);
  if (closure.kind === 'unbounded') return {...closure,x:project(interior.x),work};
  if (closure.kind !== 'optimal') return {kind:'inconclusive',work};
  const value = qdot(c,closure.x);
  const face = margin(value);
  if (face.kind !== 'optimal') return {kind:'inconclusive',work};
  if (face.x[c.length].n) return {kind:'optimal',x:project(face.x),work};
  const goal = exactText(add(lp.goal.get('[]') ?? zero,mul(lp.direction,value)));
  return {kind:lp.direction.n < 0n ? 'infimum' : 'supremum',goal,work,reason:'The goal can be approached but no feasible point attains it.'};
}
