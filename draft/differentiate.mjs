const unary = {
  sqrt: x => [Math.sqrt(x), x > 0 ? 0.5 / Math.sqrt(x) : NaN],
  abs: x => [Math.abs(x), x === 0 ? NaN : Math.sign(x)],
  sin: x => [Math.sin(x), Math.cos(x)],
  cos: x => [Math.cos(x), -Math.sin(x)],
  tan: x => [Math.tan(x), 1 / Math.cos(x) ** 2],
  asin: x => [Math.asin(x), 1 / Math.sqrt(1 - x * x)],
  acos: x => [Math.acos(x), -1 / Math.sqrt(1 - x * x)],
  atan: x => [Math.atan(x), 1 / (1 + x * x)],
  ln: x => [Math.log(x), 1 / x],
  log: x => [Math.log10(x), 1 / x / Math.LN10],
  exp: x => { const v = Math.exp(x); return [v, v]; },
  round: x => [Math.round(x), x - Math.floor(x) === 0.5 ? NaN : 0],
  floor: x => [Math.floor(x), Number.isInteger(x) ? NaN : 0],
  ceil: x => [Math.ceil(x), Number.isInteger(x) ? NaN : 0],
  sign: x => [Math.sign(x), x === 0 ? NaN : 0]
};

function binary(op, a, b, exponentMoves) {
  switch (op) {
    case '+': return [a + b, 1, 1];
    case '-': return [a - b, 1, -1];
    case '*': return [a * b, b, a];
    case '/': return [a / b, 1 / b, -(a / b) / b];
    case '^': {
      const v = Math.pow(a, b);
      const atBase = b === 0 && !exponentMoves ? 0 : a > 0 || (!exponentMoves && Number.isInteger(b)) ? b * Math.pow(a, b - 1) : NaN;
      return [v, atBase, a > 0 ? v * Math.log(a) : NaN];
    }
    default: throw new TypeError('Unsupported binary operator');
  }
}

function buildTape(expressions, names, values, definition) {
  const slots = new Map(names.map((name, i) => [name, i]));
  if (slots.size !== names.length || values.length !== names.length) throw new RangeError('Invalid differentiation inputs');
  const tape = [], cache = new Map(), visiting = new Set(), leaves = new Map();
  function add(value, edges = [], slot = -1) {
    const active = slot >= 0 || edges.some(([j]) => tape[j].active);
    const smooth = Number.isFinite(value) && edges.every(([j, d]) => tape[j].smooth && (!tape[j].active || Number.isFinite(d)));
    const i = tape.length;
    tape.push({ value, edges, slot, active, smooth });
    return i;
  }
  const val = i => tape[i].value;
  function walk(node) {
    if (cache.has(node)) return cache.get(node);
    if (visiting.has(node)) throw new RangeError('Cyclic definition');
    visiting.add(node);
    let i;
    switch (node.kind) {
      case 'number': case 'constant': i = add(node.value); break;
      case 'group': i = walk(node.arg); break;
      case 'name': {
        if (slots.has(node.name)) {
          const k = slots.get(node.name);
          if (!leaves.has(k)) leaves.set(k, add(values[k], [], k));
          i = leaves.get(k);
        } else {
          const d = definition(node.name);
          if (!d) throw new ReferenceError(node.name);
          i = walk(d);
        }
        break;
      }
      case 'unary': {
        const j = walk(node.arg), v = val(j);
        if (node.op === '-') i = add(-v, [[j, -1]]);
        else if (node.op === '%') i = add(v / 100, [[j, 0.01]]);
        else if (node.op === '+') i = j;
        else throw new TypeError('Unsupported unary operator');
        break;
      }
      case 'binary': {
        const a = walk(node.left), b = walk(node.right);
        const [v, p, q] = binary(node.op, val(a), val(b), tape[b].active);
        i = add(v, [[a, p], [b, q]]);
        break;
      }
      case 'call': {
        const args = node.args.map(walk);
        if (node.name === 'min' || node.name === 'max') {
          const vs = args.map(val), v = Math[node.name](...vs);
          const winners = vs.filter(x => x === v).length;
          i = add(v, args.map((j, k) => [j, vs[k] !== v ? 0 : winners === 1 ? 1 : NaN]));
        } else if (Object.hasOwn(unary, node.name) && args.length === 1) {
          const [v, d] = unary[node.name](val(args[0]));
          i = add(v, [[args[0], d]]);
        } else throw new TypeError('Unsupported function');
        break;
      }
      default: throw new TypeError('Unsupported node');
    }
    visiting.delete(node);
    cache.set(node, i);
    return i;
  }
  return { tape, roots: expressions.map(walk) };
}

export function jacobian(expressions, names, values, definition = () => null) {
  const { tape, roots } = buildTape(expressions, names, values, definition);
  const rows = [];
  for (const record of tape) {
    const row = new Float64Array(names.length);
    if (record.slot >= 0) row[record.slot] = 1;
    if (record.smooth) for (const [j, d] of record.edges) if (tape[j].active) {
      for (let k = 0; k < row.length; k++) row[k] += d * rows[j][k];
    }
    rows.push(row);
  }
  return { values: roots.map(i => tape[i].value), rows: roots.map(i => tape[i].smooth && rows[i].every(Number.isFinite) ? rows[i] : null) };
}

export function gradient(expression, names, values, definition = () => null) {
  const { tape, roots: [root] } = buildTape([expression], names, values, definition);
  const value = tape[root].value;
  if (!tape[root].smooth) return { value, gradient: null };
  const adjoint = new Float64Array(tape.length), out = new Float64Array(names.length);
  adjoint[root] = 1;
  for (let i = root; i >= 0; i--) {
    const { slot, edges } = tape[i], a = adjoint[i];
    if (!Number.isFinite(a)) return { value, gradient: null };
    if (a === 0) continue;
    if (slot >= 0) out[slot] += a;
    for (const [j, d] of edges) if (tape[j].active) adjoint[j] += a * d;
  }
  return { value, gradient: out.every(Number.isFinite) ? out : null };
}
