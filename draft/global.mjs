import { boxDomain } from './solve-roots.mjs';
import { intervalSystem } from './interval-system.mjs';
import { point, add, sub, mul, neg, nextUp } from './interval.mjs';
import { auditPoint } from './audit.mjs';

function push(heap,item) {
  let i = heap.length;
  while (i) {
    const p = (i-1) >> 1;
    if (heap[p].lower <= item.lower) break;
    heap[i] = heap[p];
    i = p;
  }
  heap[i] = item;
}

function pop(heap) {
  const head = heap[0], last = heap.pop();
  if (!heap.length) return head;
  let i = 0;
  while (2*i+1 < heap.length) {
    let j = 2*i+1;
    if (j+1 < heap.length && heap[j+1].lower < heap[j].lower) j++;
    if (last.lower <= heap[j].lower) break;
    heap[i] = heap[j];
    i = j;
  }
  heap[i] = last;
  return head;
}

export function solveGlobalSheet(model,{workLimit=20000,absoluteGap=1e-8}={}) {
  if (!model.objective || !Number.isSafeInteger(workLimit) || workLimit < 0 || !Number.isFinite(absoluteGap) || absoluteGap < 0) return null;
  const domain = boxDomain(model,workLimit);
  if (!domain || domain.equations.length) return null;
  const {box,definition} = domain, variables = model.unknowns;
  const expression = model.objective.expression, max = model.objective.direction === 'max';
  const orient = interval => max ? neg(interval) : interval;
  const evaluate = region => intervalSystem([expression],variables,region,definition);
  const heap = [];
  let work = domain.work, upper = Infinity, retired = Infinity, best = null;
  const cost = 4*(1+variables.length);
  function sample(x) {
    const result = evaluate(x.map(point));
    if (!result) return null;
    const value = orient(result.values[0]);
    if (value[1] < upper) {
      const entries = variables.map((name,i) => [name,x[i]]);
      const audit = auditPoint({definitions:model.definitions,constraints:model.rules,objective:expression},entries);
      if (audit.ok) {
        upper = value[1];
        best = {audit,goal:audit.objective,names:entries.map(([name,value]) => ({name,value})),goalInterval:result.values[0]};
      }
    }
    return value;
  }
  function visit(region,inherited) {
    work += cost;
    const enclosure = evaluate(region);
    if (!enclosure) return false;
    const center = region.map(([l,h]) => Math.max(l,Math.min(h,l/2+h/2)));
    const value = sample(center);
    let lower = Math.max(inherited,orient(enclosure.values[0])[0]);
    const gradient = enclosure.jacobian[0].map(orient);
    if (value) {
      const affine = gradient.reduce((sum,g,i) => add(sum,mul(g,sub(region[i],point(center[i])))),value);
      lower = Math.max(lower,affine[0]);
    }
    if (lower >= upper) return true;
    sample(gradient.map(([l,h],i) => l >= 0 ? region[i][0] : h <= 0 ? region[i][1] : center[i]));
    if (lower >= upper) return true;
    let axis = -1, width = -1;
    region.forEach(([l,h],i) => {
      if (center[i] > l && center[i] < h && h-l > width) { width = h-l; axis = i; }
    });
    if (axis < 0 || nextUp(upper-lower) <= absoluteGap) retired = Math.min(retired,lower);
    else push(heap,{region,lower,axis,mid:center[axis]});
    return true;
  }
  if (work+cost > workLimit || !visit(box,-Infinity)) return null;
  while (heap.length && work+2*cost <= workLimit) {
    if (nextUp(upper-heap[0].lower) <= absoluteGap) break;
    const {region,axis,mid,lower} = pop(heap);
    if (lower >= upper) continue;
    for (const bound of [[region[axis][0],mid],[mid,region[axis][1]]]) {
      const child = region.slice();
      child[axis] = bound;
      if (!visit(child,lower)) retired = Math.min(retired,lower);
    }
  }
  if (!best) return {kind:'inconclusive',diagnostics:model.diagnostics,work,reason:'No audited incumbent.'};
  const lower = Math.min(upper,retired,heap[0]?.lower ?? Infinity);
  const gap = lower === upper ? 0 : nextUp(upper-lower);
  return {kind:'global-bound',...best,bound:max ? -lower : lower,gap,withinTolerance:gap <= absoluteGap,work,box,variables,diagnostics:model.diagnostics};
}
