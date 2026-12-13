import {q, add, sub, neg, mul, cmp, qdot, exactText} from './exact.mjs';
import {solveStandard} from './two-phase.mjs';

const zero = q(0n), one = q(1n);
const floor = v => v.n / v.d - (v.n < 0n && v.n % v.d ? 1n : 0n);

function relaxation(lp, node, limits) {
  const bounds = [...node.bounds.values()];
  const padding = bounds.map(() => zero);
  const A = lp.A.map(row => row.concat(padding));
  const b = lp.b.slice(), c = lp.c.concat(padding);
  bounds.forEach(({slot,upper,value},i) => {
    const row = Array(c.length).fill(zero);
    row[2*slot] = upper ? one : neg(one);
    row[2*slot+1] = neg(row[2*slot]);
    row[lp.c.length+i] = one;
    A.push(row);
    b.push(upper ? value : neg(value));
  });
  return solveStandard(A,b,c,limits);
}

export function integerSearch(lp, integerSlots, limits) {
  let work = 0, nodes = 0, incumbent = null;
  const queue = [{bounds:new Map(),bound:null}];
  while (queue.length && work < limits.workLimit && nodes < limits.nodeLimit) {
    const node = queue.pop();
    if (incumbent && cmp(node.bound,incumbent.value) <= 0) continue;
    const r = relaxation(lp,node,{...limits,workLimit:limits.workLimit-work});
    work += r.work;
    nodes++;
    if (r.kind === 'infeasible') continue;
    if (r.kind !== 'optimal') { queue.push(node); break; }
    const x = r.x.slice(0,lp.c.length), value = qdot(lp.c,x);
    if (incumbent && cmp(value,incumbent.value) <= 0) continue;
    let branch = null;
    for (const slot of integerSlots) {
      const v = sub(x[2*slot],x[2*slot+1]);
      if (v.d === 1n) continue;
      const lower = q(floor(v)), fraction = sub(v,lower);
      const distance = fraction.n*2n <= fraction.d ? fraction : sub(one,fraction);
      if (!branch || cmp(distance,branch.distance) > 0) branch = {slot,lower,distance};
    }
    if (!branch) { incumbent = {x,value}; continue; }
    const {slot,lower} = branch;
    let lo = 0, hi = queue.length;
    while (lo < hi) {
      const mid = (lo+hi) >>> 1;
      if (cmp(queue[mid].bound,value) <= 0) lo = mid+1;
      else hi = mid;
    }
    const child = upper => {
      const bounds = new Map(node.bounds);
      bounds.set(2*slot+Number(upper),{slot,upper,value:upper ? lower : add(lower,one)});
      return {bounds,bound:value};
    };
    queue.splice(lo,0,child(false),child(true));
  }
  const best = queue.at(-1)?.bound;
  const pending = queue.length && (!incumbent || !best || cmp(best,incumbent.value) > 0);
  const limit = pending ? best : incumbent?.value;
  const bound = limit ? exactText(add(lp.goal.get('[]') ?? zero,mul(lp.direction,limit))) : null;
  const gap = incumbent && limit ? exactText(sub(limit,incumbent.value)) : null;
  const kind = pending ? 'inconclusive' : incumbent ? 'integer-candidate' : 'no-integer-candidate';
  return {kind,incumbent,nodes,work,bound,gap};
}
