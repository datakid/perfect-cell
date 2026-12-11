#!/bin/bash
cd /home/claude/work/perfect-cell
B=/home/claude/work/tmp
F=src/engine/model/build.js
cp $F $B/build.bak
restore() { cp $B/build.bak $F; }
mut() {
  python3 - "$F" "$1" "$2" <<'PY'
import sys
p,a,b=sys.argv[1:4]
s=open(p).read()
if a not in s: sys.exit(3)
open(p,'w').write(s.replace(a,b,1))
PY
  if [ $? -ne 0 ]; then echo "[find text missing] ${1:0:70}"; return; fi
  r=$(timeout 300 node $B/runtests.mjs 2>&1 | tail -1 | cut -c1-40)
  echo "${1:0:66}  ->  $r"
  restore
}
mut "const e = side(q, 1, line), s = S.slot(key, nm);" "const s = S.slot(key, nm), e = side(q, 1, line);"
mut "if (q.ops.length === 1 && single(q.parts[0])) S.claimed.add(q.parts[0][0].text.toLowerCase());" ""
mut "if (v === '<' || v === '>') strict = true;" "if (v === '<') strict = true;"
mut "if (p.k === 'ask') want.add(p.name);" ""
mut "if (e.ids.size) throw new ParseError('E_GUESS_NOT_NUMBER'" "if (e.ids.size > 99) throw new ParseError('E_GUESS_NOT_NUMBER'"
mut "if (tol.set) throw new ParseError('E_TOLERANCE_TWICE'" "if (tol.set > 1) throw new ParseError('E_TOLERANCE_TWICE'"
mut "tol.whole = tol.audit = 10 * v;" "tol.whole = tol.audit = 9 * v;"
mut "if (p.rel) rel(X[i].rel, i);" "if (false) rel(X[i].rel, i);"
mut "if (has(FN, key) && open(tokens[i + 1])) continue;" "if (has(FN, key)) continue;"
mut "if (!S.claimed.has(key) && has(CONST, key)) continue;" "if (has(CONST, key)) continue;"
mut "label: p.label };" "label: '' };"
mut "if (!o) throw new ParseError('E_UNFINISHED'" "if (false) throw new ParseError('E_UNFINISHED'"
mut "(p.vary || []).forEach(n => want.add(n));" ""
echo "--- baseline:"; node $B/runtests.mjs 2>&1 | tail -1
