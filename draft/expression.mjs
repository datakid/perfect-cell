const builtins = Object.assign(Object.create(null), {
  sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10,
  exp: Math.exp, min: Math.min, max: Math.max, round: Math.round, floor: Math.floor,
  ceil: Math.ceil, sign: Math.sign
});
const symbols = { '≤': '<=', '⩽': '<=', '≥': '>=', '⩾': '>=', '×': '*', '·': '*', '÷': '/', '−': '-', '–': '-' };
export function tokenize(source, offset = 0) {
  const re = /\s+|(?:\d+\.(?!\.)\d*|\.\d+|\d+)(?:e[+-]?\d+)?|[A-Za-z_]\w*|<=|>=|=<|=>|==|\.\.|\/\/|[^]/gi;
  const out = [];
  for (const m of source.matchAll(re)) {
    const raw = m[0];
    if (raw === '#' || raw === '//') break;
    if (/^\s+$/.test(raw)) continue;
    const start = offset + m.index;
    const kind = /^(?:\d|\.\d)/.test(raw) ? 'number' : /^[A-Za-z_]/.test(raw) ? 'name' : (symbols[raw] ?? raw);
    out.push({ kind, raw, start, end: start + raw.length });
  }
  return out;
}
export function parseExpression(tokens, { claimed = new Set(), eof = tokens.at(-1)?.end ?? 0 } = {}) {
  let i = 0;
  const peek = () => tokens[i]?.kind;
  function fail(message, token = tokens[i]) {
    throw Object.assign(new SyntaxError(message), { start: token?.start ?? eof, end: token?.end ?? eof });
  }
  const eat = kind => peek() === kind ? tokens[i++] : null;
  const need = kind => eat(kind) ?? fail(`Expected ${kind}`);
  const binary = (op, left, right) => ({ kind: 'binary', op, left, right, start: left.start, end: right.end });
  function aggregate(name, token) {
    const list = eat('['), args = [];
    let count = 0n;
    const literal = (n,span) => ({kind:'number',raw:String(n),value:Number(n),start:span.start,end:span.end});
    do {
      const term = add();
      if (eat('..')) {
        const last = add();
        const integer = node => {
          if (node.kind === 'unary' && ['+','-'].includes(node.op)) return (node.op === '-' ? -1n : 1n)*integer(node.arg);
          if (node.kind !== 'number' || !/^\d{1,100}$/.test(node.raw)) fail('Use integer endpoints for a range',node);
          return BigInt(node.raw);
        };
        const a = integer(term), b = integer(last), length = (a < b ? b-a : a-b)+1n;
        args.push(literal((a+b)*length/2n,{start:term.start,end:last.end}));
        count += length;
      } else { args.push(term); count++; }
    } while (eat(','));
    if (list) need(']');
    const close = need(')');
    function sum(lo,hi) {
      if (hi-lo === 1) return args[lo];
      const mid = (lo+hi) >>> 1;
      return binary('+',sum(lo,mid),sum(mid,hi));
    }
    const total = sum(0,args.length);
    const arg = name === 'avg' ? binary('/',total,literal(count,close)) : total;
    return {kind:'group',arg,start:token.start,end:close.end};
  }
  function primary() {
    const t = eat('number');
    if (t) return { ...t, value: Number(t.raw) };
    const open = eat('(');
    if (open) {
      const arg = add();
      return { kind: 'group', arg, start: open.start, end: need(')').end };
    }
    const n = eat('name');
    if (!n) return fail('Expected an expression');
    const name = n.raw.toLowerCase();
    if (eat('(')) {
      if (name === 'sum' || name === 'avg') return aggregate(name,n);
      if (!Object.hasOwn(builtins, name)) return fail(`Unknown function ${n.raw}`, n);
      const args = [add()];
      while (eat(',')) args.push(add());
      const close = need(')');
      if (args.length !== 1 && name !== 'min' && name !== 'max') return fail(`Expected one argument for ${n.raw}`, n);
      return { ...n, kind: 'call', name, args, end: close.end };
    }
    if (!claimed.has(name) && (name === 'pi' || name === 'e')) return { ...n, kind: 'constant', name, value: name === 'pi' ? Math.PI : Math.E };
    return { ...n, name };
  }
  function power() {
    let arg = primary();
    for (let t; (t = eat('%'));) arg = { kind: 'unary', op: '%', arg, start: arg.start, end: t.end };
    return eat('^') ? binary('^', arg, unary()) : arg;
  }
  function unary() {
    const t = eat('-') ?? eat('+');
    if (!t) return power();
    const arg = unary();
    return { kind: 'unary', op: t.kind, arg, start: t.start, end: arg.end };
  }
  function term() {
    let left = unary();
    for (;;) {
      const t = eat('*') ?? eat('/');
      if (t) { left = binary(t.kind, left, unary()); continue; }
      const a = tokens[i - 1]?.kind, b = peek();
      if (b === '(' || (b === 'name' && ['number', ')', '%'].includes(a)) || (b === 'number' && a === ')')) left = binary('*', left, power());
      else return left;
    }
  }
  function add() {
    let left = term();
    for (let t; (t = eat('+') ?? eat('-'));) left = binary(t.kind, left, term());
    return left;
  }
  const result = add();
  if (i < tokens.length) fail(`Unexpected ${tokens[i].raw}`);
  return result;
}

export function evaluate(node, read) {
  switch (node.kind) {
    case 'number': case 'constant': return node.value;
    case 'name': return read(node.name);
    case 'group': return evaluate(node.arg, read);
    case 'call': return builtins[node.name](...node.args.map(a => evaluate(a, read)));
    case 'unary': {
      const a = evaluate(node.arg, read);
      return node.op === '-' ? -a : node.op === '%' ? a / 100 : a;
    }
    case 'binary': {
      const a = evaluate(node.left, read), b = evaluate(node.right, read);
      switch (node.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '^': return Math.pow(a, b);
      }
    }
  }
  throw new TypeError('Invalid expression node');
}
