export function node(t, s, line, props) {
  return { t, s, line, ...props };
}

export function children(n) {
  if (n.t === 'call') return n.args;
  if (n.b) return [n.a, n.b];
  return n.a ? [n.a] : [];
}

export function walk(n, visit) {
  visit(n);
  for (const c of children(n)) walk(c, visit);
}

export function resolveNames(n, fn) {
  if (n.t === 'name') return fn(n);
  if (n.t === 'call') return { ...n, args: n.args.map(a => resolveNames(a, fn)) };
  const out = { ...n };
  if (n.a) out.a = resolveNames(n.a, fn);
  if (n.b) out.b = resolveNames(n.b, fn);
  return out;
}
