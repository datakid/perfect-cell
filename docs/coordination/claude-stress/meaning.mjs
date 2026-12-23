import fs from 'node:fs'; import path from 'node:path';
const [root = '/home/claude/perfect-cell', mode = 'gen', count = '20000', seed0 = '1'] = process.argv.slice(2);
const legacy = await import(root + '/tests/oracle/legacy.js');
const { build } = await import(root + '/src/engine/model/build.js');
let seed = +seed0;
const rnd = k => { seed = (seed * 48271) % 2147483647; return seed % k; };
const pick = a => a[rnd(a.length)];
const NAMES = ['x', 'y', 'z', 'a', 'b', 'price', 'units', 'cost', 'm', 's', 'h', 'g', 'kg', 'km', 'l', 't', 'n', 'd', 'w', 'k', 'min', 'max', 'in', 'to', 'of', 'per', 'at', 'as', 'by', 'is', 'sum', 'total', 'table', 'list', 'e', 'pi', 'date', 'day', 'week', 'month', 'year', 'each', 'row', 'and', 'or', 'not', 'if', 'for', 'over', 'under', 'whole', 'integer', 'vary', 'find', 'solve', 'between', 'percent', 'plus', 'times', 'possible', 'large', 'x1', 'a_b', 'Price', 'X', 'hour', 'gal', 'oz', 'lb', 'ft', 'mi', 'A', 'V', 'W', 'J', 'N', 'K', 'C', 'F'];
const num = () => pick(['0', '1', '2', '3', '10', '12.5', '.5', '1.', '100', '1e3', '2E-2', '1,000', '$5', '€3', '5%', '007', '1_000', '2026-01-02', '3k', '1 000']);
const name = () => (rnd(3) ? pick(['x', 'y', 'z', 'a', 'price', 'cost']) : pick(NAMES));
const atom = d => pick([num, num, name, name, name, () => num() + name(), () => num() + ' ' + name(), () => '(' + expr(d + 1) + ')', () => pick(['sqrt', 'abs', 'ln', 'exp', 'log', 'log10', 'round', 'floor', 'ceil', 'sin', 'min', 'max', 'sum', 'avg', 'pow', 'sign', 'mod', 'cbrt', 'int']) + '(' + expr(d + 1) + (rnd(4) ? '' : ', ' + expr(d + 1)) + ')', () => num() + '(' + expr(d + 1) + ')', () => '|' + expr(d + 1) + '|', () => name() + '(' + expr(d + 1) + ')'])();
const expr = (d = 0) => {
  if (d > 1) return pick([num, name])();
  let s = (rnd(8) ? '' : '-') + atom(d);
  for (let i = rnd(3); i > 0; i--) s += pick([' + ', ' - ', ' * ', ' / ', '^', ' ', ' plus ', ' times ', ' minus ', ' divided by ', ' x ', '*', '**', ' % ', ' × ', ' ÷ ', ' − ']) + atom(d);
  if (!rnd(12)) s += pick([' squared', ' cubed', '%', ' percent', '% of ' + name(), '!', ' percent of ' + name()]);
  return s;
};
const rel = () => pick(['=', '<=', '>=', '<', '>', '==', '≤', '≥', ' is ', ' equals ', ' is at least ', ' at most ', ' is less than ', ' more than ', ' up to ', ' =< ', ' => ', ' is equal to ', ' no more than ', ' is below ', ' are ']);
const line = () => pick([
  () => name() + ' = ' + expr(), () => name() + ' = ' + num(), () => expr() + rel() + expr(), () => expr() + rel() + expr(), () => num() + rel() + name() + rel() + num(),
  () => name() + pick([' between ', ' is between ']) + expr() + ' and ' + expr(), () => name() + pick([' = ?', ' ?', '?', ' = ? ' + num(), ' = ' + num() + ' ?', '=' + num() + '?']),
  () => pick(['maximize ', 'minimize ', 'max ', 'min ', 'maximise ']) + expr() + pick(['', '', ' by changing ' + name(), ' by ' + name(), ' varying ' + name() + ', ' + name()]),
  () => pick(['make ', '']) + expr() + ' as ' + pick(['large', 'small', 'big', 'low', 'high', 'little', 'great']) + ' as possible',
  () => pick(['vary ', 'find ', 'solve for ', 'change ', 'adjust ', 'what is ', 'unknown ', 'solve ']) + name() + pick(['', ', ' + name(), ' and ' + name(), ' ?']),
  () => pick(['integer ', 'whole ', 'integers ']) + name() + pick(['', ', ' + name()]), () => name() + pick([' is whole', ' is an integer', ' are whole numbers', ' is a whole number']),
  () => 'tolerance ' + pick(['1e-6', '0.001', '5', 'x']), () => pick(['# ', '// ']) + expr(), () => expr() + pick([' # note', ' // note', ' ; ' + expr(), ':', ',']), () => expr(), () => name() + ': ' + expr(), () => name() + ' := ' + expr()
])();
const corpus = [];
if (mode === 'mutate') {
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.json')) { const j = JSON.parse(fs.readFileSync(p)); for (const c of [].concat(j.cases ?? j)) { const t = c && (c.sheet ?? c.text); if (typeof t === 'string') corpus.push(t); } } });
  walk(root + '/tests/corpus');
  legacy.examples.forEach(e => corpus.push(e.text ?? e.t ?? e[1] ?? ''));
}
const mutate = text => {
  const lines = text.split('\n');
  for (let k = 1 + rnd(3); k > 0; k--) {
    const i = rnd(lines.length);
    const ids = [...new Set((text.match(/[A-Za-z_]\w*/g) || []))];
    const how = rnd(6);
    if (how === 0 && ids.length) { const from = pick(ids), to = pick(NAMES); for (let j = 0; j < lines.length; j++) lines[j] = lines[j].replace(new RegExp('\\b' + from + '\\b', 'g'), to); }
    else if (how === 1) lines.splice(i, 0, line());
    else if (how === 2) lines[i] = lines[i].replace(/\d+/, num());
    else if (how === 3) lines[i] = lines[i] + pick([' + ', ' * ', ' ', ' - ']) + atom(1);
    else if (how === 4) lines[i] = lines[i].replace(/<=|>=|=|<|>/, rel());
    else lines[i] = lines[i].replace(/ \* /, pick([' ', '', ' x ', ' times ', '·']));
  }
  return lines.join('\n');
};
const POINTS = [0.37, 1.9, -2.3, 7.11];
const round = v => (Number.isNaN(v) ? 'nan' : !Number.isFinite(v) ? String(v) : Math.abs(v) < 1e-9 ? '0' : v.toPrecision(9));
function meaning(M) {
  const unk = M.unk.map(s => M.names[s].toLowerCase());
  const order = [...unk].sort();
  const out = { unk: order.join(), ints: M.ints.map(i => unk[i]).sort().join(), ask: !!M.ask, strict: !!M.strict, tol: M.tol.set ? M.tol.feas : 0, obj: M.obj ? M.obj.sign : 0, at: [] };
  for (const p of POINTS) {
    const value = new Map(order.map((n, k) => [n, p + k * 0.61]));
    const E = M.run(unk.map(n => value.get(n)));
    const cons = M.cons.map(c => { let l = c.l(E), r = c.r(E), op = c.op; if (op === '>') { [l, r] = [r, l]; op = '<'; } if (op === '=') return '= ' + round(Math.abs(l - r)); return '< ' + round(l - r); }).sort();
    const names = M.names.map((n, i) => [n.toLowerCase(), i]).filter(([n, i]) => !unk.includes(n)).map(([n, i]) => n + '=' + round(E[i])).sort().join();
    const shown = M.out.map((r, i) => (r.k === 'val' && r.f ? i + ':' + round(r.f(E)) : '')).filter(Boolean).join();
    const kinds = M.out.map(r => r.k).join();
    out.at.push({ cons: cons.join(';'), goal: M.obj ? round(M.obj.f(E)) : '', names, shown, kinds });
  }
  return out;
}
const found = new Map();
let accepted = 0, rejected = 0, silentOk = 0, crashes = 0;
for (let i = 0; i < +count; i++) {
  const text = mode === 'mutate' ? mutate(pick(corpus)) : Array.from({ length: 1 + rnd(4) }, line).join('\n');
  let L, a;
  try { L = legacy.build(text); if (L.err >= 0) continue; a = meaning(L); } catch (e) { continue; }
  accepted++;
  let N, b;
  try { N = build(text); if (N.err >= 0) { rejected++; const d = (N.diagnostics || []).find(x => x.severity === 'error') || (N.diagnostics || []).find(x => x.line === N.err); const k = d && d.message ? 'reject ' + d.code : 'reject NO ERROR MESSAGE'; note(k, text, d && d.message); continue; } b = meaning(N); }
  catch (e) { crashes++; note('crash ' + e.constructor.name + ' ' + e.message.slice(0, 60), text); continue; }
  const keys = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (!keys.length) { silentOk++; continue; }
  if (N.cons.some(c => c.tightened) && keys.join() === 'at') { silentOk++; continue; }
  const small = shrink(text);
  const S = build(small);
  const told = [...new Set((S.diagnostics || []).map(d => d.code))].sort().join(',');
  const goalParen = /^\s*(maximi[sz]e|minimi[sz]e|max|min)\s+\(/im.test(small);
  const d = differ(small);
  const what = d.includes('at') ? ['cons', 'goal', 'names', 'shown', 'kinds'].filter(f => meaning(legacy.build(small)).at.some((p, i) => p[f] !== meaning(build(small)).at[i][f])).join('/') : '';
  const announced = /I_DATE_READ|I_UNIT_READ/.test(told);
  note((goalParen ? 'GOAL-PAREN' : announced ? 'UNIT-OR-DATE' : 'OTHER ' + told) + ' differs ' + d.join('+') + ' ' + what, small, '');
}
function differ(text) {
  try {
    const L = legacy.build(text);
    if (L.err >= 0) return [];
    const N = build(text);
    if (N.err >= 0) return [];
    const a = meaning(L), b = meaning(N);
    const keys = Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
    return N.cons.some(c => c.tightened) && keys.join() === 'at' ? [] : keys;
  } catch (e) { return []; }
}
function shrink(text) {
  let lines = text.split('\n');
  const tries = [l => l.split(/(?=[ ][+*\/-][ ])/), l => l.split(/(?= )/)];
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < lines.length && lines.length > 1; i++) {
      const next = lines.filter((_, j) => j !== i);
      if (differ(next.join('\n')).length) { lines = next; again = true; break; }
    }
    if (again) continue;
    outer: for (let i = 0; i < lines.length; i++) for (const cut of tries) {
      const parts = cut(lines[i]);
      for (let j = 0; j < parts.length && parts.length > 1; j++) {
        const line = parts.filter((_, k) => k !== j).join('').trim();
        const next = lines.map((l, k) => (k === i ? line : l));
        if (line && line !== lines[i] && differ(next.join('\n')).length) { lines = next; again = true; break outer; }
      }
    }
  }
  return lines.join('\n');
}
function note(key, text, extra) {
  const got = found.get(key) || { n: 0, text, extra };
  got.n++;
  if (text.length < got.text.length) { got.text = text; got.extra = extra; }
  found.set(key, got);
}
console.log(JSON.stringify({ mode, accepted, same: silentOk, rejected, crashes }));
for (const [k, v] of [...found].sort((p, q) => q[1].n - p[1].n)) console.log(v.n, k, JSON.stringify(v.text), v.extra || '');
