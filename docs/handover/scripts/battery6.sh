#!/bin/bash
cd /home/claude/work/perfect-cell
B=/home/claude/work/tmp
FILES="src/engine/audit/certify.js src/engine/audit/residual.js src/engine/audit/evaluate.js src/engine/result.js src/engine/solve.js"
for f in $FILES; do cp $f $B/$(basename $f).b6; done
restore() { for f in $FILES; do cp $B/$(basename $f).b6 $f; done; }
mut() {
  python3 - "$1" "$2" "$3" <<'PY'
import sys
p,a,b=sys.argv[1:4]
s=open(p).read()
if a not in s: sys.exit(3)
open(p,'w').write(s.replace(a,b,1))
PY
  if [ $? -ne 0 ]; then echo "[find text missing] ${2:0:70}"; return; fi
  r=$(timeout 300 node $B/runtests.mjs 2>&1 | tail -1 | cut -c1-40)
  echo "${2:0:70}  ->  $r"
  restore
}
C=src/engine/audit/certify.js
mut $C "else if (R.status === 'solved' && sound) trust = 'verified';" "else if (R.status === 'solved') trust = 'verified';"
mut $C "(ctx.completeSearch || ctx.convex)" "(ctx.completeSearch && ctx.convex)"
mut $C "R.status === 'infeasible' && ctx.completeSearch && linear && ctx.crossChecked" "R.status === 'infeasible' && ctx.completeSearch && ctx.crossChecked"
mut $C "R.status === 'infeasible' && ctx.completeSearch && linear && ctx.crossChecked" "R.status === 'infeasible' && ctx.completeSearch && linear"
mut $C "else if (R.status === 'unbounded' && ctx.completeSearch && linear) trust = 'verified';" "else if (R.status === 'unbounded' && ctx.completeSearch) trust = 'verified';"
mut $C "if (ctx.budgetHit && (R.status === 'infeasible' || R.status === 'optimal')) trust = cap(trust, 'unproven');" ""
mut $C "if (ctx.userTolOverride) trust = cap(trust, 'verified');" ""
mut $C "if (!sound && (R.status === 'solved' || R.status === 'optimal')) trust = cap(trust, 'unproven');" ""
mut $C "const BLANK = new Set(['empty', 'calc', 'false', 'ask', 'free']);" "const BLANK = new Set(['empty', 'false', 'ask', 'free']);"
mut src/engine/audit/residual.js "for (const i of M.ints) v = Math.max(v, Math.abs(x[i] - Math.round(x[i])));" ""
mut src/engine/audit/residual.js "c.op === '=' ? Math.abs(d) : c.op === '<' ? d : -d" "c.op === '=' ? Math.abs(d) : c.op === '<' ? -d : d"
mut src/engine/audit/evaluate.js "return evaluate(n.a, E) / 100;" "return evaluate(n.a, E) * 0.01;"
mut src/engine/audit/evaluate.js "for (const d of M.defs) E[d.slot] = evaluate(d.ast, E);" ""
mut src/engine/result.js "return Object.is(v, -0) ? 0 : v;" "return v;"
mut src/engine/result.js "alts: R.alts.map(a => ({ x: Array.from(a.x) }))," "alts: R.alts,"
mut src/engine/solve.js "crossChecked: R.legacy === 'proven'," "crossChecked: true,"
mut src/engine/solve.js "completeSearch: R.legacy === 'proven'," "completeSearch: true,"
mut src/engine/solve.js "budgetHit: R.cut === true," "budgetHit: false,"
echo "--- baseline:"; node $B/runtests.mjs 2>&1 | tail -1
