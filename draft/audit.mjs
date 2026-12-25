const functions = new Map([
  ['sqrt', Math.sqrt], ['abs', Math.abs], ['sin', Math.sin], ['cos', Math.cos], ['tan', Math.tan],
  ['asin', Math.asin], ['acos', Math.acos], ['atan', Math.atan], ['ln', Math.log], ['log', Math.log10],
  ['exp', Math.exp], ['min', Math.min], ['max', Math.max], ['round', Math.round], ['floor', Math.floor],
  ['ceil', Math.ceil], ['sign', Math.sign]
]);

export function auditPoint({ definitions = [], constraints = [], integerNames = [], objective = null }, point, { feasibility = 1e-6, integrality = feasibility } = {}) {
  if (![feasibility, integrality].every(x => Number.isFinite(x) && x >= 0)) throw new RangeError('Invalid audit limits');
  const env = new Map(point);
  if ([...env.values()].some(v => !Number.isFinite(v))) return { ok: false, residual: Infinity, objective: null, violations: [] };
  function run(tree) {
    const stack = [[tree, false]], values = [];
    while (stack.length) {
      const [node, ready] = stack.pop();
      switch (node.kind) {
        case 'number': values.push(Number(node.raw)); break;
        case 'constant': values.push(node.name === 'pi' ? Math.PI : node.name === 'e' ? Math.E : NaN); break;
        case 'name': values.push(env.get(node.name)); break;
        case 'group': stack.push([node.arg, false]); break;
        case 'unary':
          if (!ready) stack.push([node, true], [node.arg, false]);
          else {
            const x = values.pop();
            values.push(node.op === '%' ? x / 100 : node.op === '-' ? -x : node.op === '+' ? x : NaN);
          }
          break;
        case 'binary':
          if (!ready) stack.push([node, true], [node.right, false], [node.left, false]);
          else {
            const b = values.pop(), a = values.pop();
            switch (node.op) {
              case '+': values.push(a + b); break;
              case '-': values.push(a - b); break;
              case '*': values.push(a * b); break;
              case '/': values.push(a / b); break;
              case '^': values.push(a ** b); break;
              default: values.push(NaN);
            }
          }
          break;
        case 'call':
          if (!ready) {
            stack.push([node, true]);
            for (let i = node.args.length - 1; i >= 0; i--) stack.push([node.args[i], false]);
          } else {
            const args = values.splice(values.length - node.args.length, node.args.length);
            values.push(functions.get(node.name)?.(...args));
          }
          break;
        default: return NaN;
      }
      if (values.length && !Number.isFinite(values.at(-1))) return NaN;
    }
    return values.length === 1 ? values[0] : NaN;
  }
  const violations = [];
  let residual = 0;
  function record(kind, target, miss, limit, fails = miss > limit) {
    residual = Math.max(residual, Number.isFinite(miss) ? miss : Infinity);
    if (fails || !Number.isFinite(miss)) violations.push({ kind, target, miss });
  }
  for (const { name, expression } of definitions) {
    if (env.has(name)) record('definition', name, Infinity, 0);
    const value = run(expression);
    if (!Number.isFinite(value)) record('definition', name, Infinity, 0);
    env.set(name, value);
  }
  for (const { line, left, right, op, scale = 1 } of constraints) {
    const a = run(left), b = run(right), delta = (a - b) * scale;
    if (!Number.isFinite(delta) || !(scale > 0 && Number.isFinite(scale))) { record('rule', line, Infinity, 0); continue; }
    if (op === '=') record('rule', line, Math.abs(delta), feasibility);
    else if (op === '<=' || op === '>=') record('rule', line, Math.max(0, op === '<=' ? delta : -delta), feasibility);
    else if (op === '<' || op === '>') record('rule', line, Math.max(0, op === '<' ? delta : -delta), 0, op === '<' ? !(a < b) : !(a > b));
    else record('rule', line, Infinity, 0);
  }
  for (const name of integerNames) {
    const x = env.get(name);
    record('integer', name, Math.abs(x - Math.round(x)), integrality);
  }
  const goal = objective ? run(objective) : null;
  if (objective && !Number.isFinite(goal)) record('objective', null, Infinity, 0);
  return { ok: violations.length === 0, residual, objective: goal, violations };
}
