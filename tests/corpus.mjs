import {solveSheet} from '../draft/solve-sheet.mjs';

export function* cases() {
  for (let i=1; i<=75; i++) {
    const x = i-38, y = 2*i+1;
    yield {text:`x+y = ${x+y}\nx-y = ${x-y}\nmaximize 2x+y`,kind:'optimal',goal:String(2*x+y)};
    yield {text:`x is whole\n3x <= ${3*x+2}\nmaximize 2x+7`,kind:'integer-candidate',goal:String(2*x+7)};
    yield {text:`minimize (x-${i})^2+${y}`,kind:'quadratic-candidate',goal:String(y)};
    yield {text:`x between 1 and 2\n${i} * x^2 = ${2*i}`,kind:'root-search',root:Math.SQRT2};
  }
}

export function runCorpus() {
  const failures = [];
  let total = 0;
  for (const item of cases()) {
    total++;
    try {
      const r = solveSheet(item.text);
      const ok = item.root ? r.distinctCount === 1 && r.roots[0][0][0] <= item.root && r.roots[0][0][1] >= item.root : r.audit?.ok && r.goal === item.goal;
      if (r.kind !== item.kind || !ok) failures.push({item,actual:r.kind,goal:r.goal});
    } catch (error) { failures.push({item,error:error.message}); }
  }
  return {total,failures};
}
