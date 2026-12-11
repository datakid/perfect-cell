#!/bin/bash
cd /home/claude/work/perfect-cell
B=/home/claude/work/tmp
for f in src/engine/parse/parser.js src/engine/parse/ast.js src/engine/eval/float.js; do cp $f $B/$(basename $f).bak; done
restore() { for f in src/engine/parse/parser.js src/engine/parse/ast.js src/engine/eval/float.js; do cp $B/$(basename $f).bak $f; done; }
mut() {
  python3 - "$1" "$2" "$3" <<'PY'
import sys
p,a,b=sys.argv[1:4]
s=open(p).read()
if a not in s: sys.exit(3)
open(p,'w').write(s.replace(a,b,1))
PY
  if [ $? -ne 0 ]; then echo "$(basename $1): [find text missing] ${2:0:60}"; return; fi
  r=$(timeout 200 node $B/runtests.mjs 2>&1 | tail -1 | cut -c1-40)
  echo "$(basename $1): ${2:0:58}  ->  $r"
  restore
}
P=src/engine/parse/parser.js
mut $P "if (eat('^')) {" "if (false) {"
mut $P "const b = unary();
      return node('pow'" "const b = power();
      return node('pow'"
mut $P "eat('+');
    return power();" "return power();"
mut $P "for (let k = tokens[p]; op(k, '%'); k = tokens[p]) {" "for (let k = tokens[p]; false; k = tokens[p]) {"
mut $P "(op(prev, ')') && k.t === 'num')" "false"
mut $P "(prev.t === 'num' || op(prev, ')') || op(prev, '%')) && k.t === 'name'" "(prev.t === 'num' || op(prev, ')')) && k.t === 'name'"
mut $P "const n = MULTI.has(key) ? args.length >= 1 : args.length === 1;" "const n = true;"
mut $P "prev.t === 'name' && prev.to === k.from && a.t === 'name'" "prev.t === 'name' && a.t === 'name'"
mut $P "if (k.t === 'name' && prev.t === 'name') throw" "if (false) throw"
mut $P "const end = tokens.length ? tokens[tokens.length - 1].to : 0;" "const end = 0;"
mut $P "a = node('pct', [a.s[0], k.to], line, { a });" "a = node('pct', [a.s[0], k.from], line, { a });"
mut $P "'<=', '>=', '=<', '=>', '=='" "'<='"
mut src/engine/eval/float.js "return E => x(E) / 100;" "return E => x(E) * 0.01;"
mut src/engine/eval/float.js "return E => Math.pow(a(E), b(E));" "return E => a(E) ** b(E) + 0;"
mut src/engine/eval/float.js "return E => x(E) - b(E);" "return E => x(E) + -b(E) + 0;"
mut src/engine/eval/float.js "return E => f(...a.map(g => g(E)));" "return E => f(a[0](E));"
mut src/engine/parse/ast.js "if (n.a) out.a = resolveNames(n.a, fn);
  if (n.b) out.b = resolveNames(n.b, fn);" "if (n.b) out.b = resolveNames(n.b, fn);
  if (n.a) out.a = resolveNames(n.a, fn);"
echo "--- baseline:"; node $B/runtests.mjs 2>&1 | tail -1
