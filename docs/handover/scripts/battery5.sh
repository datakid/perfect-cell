#!/bin/bash
cd /home/claude/work/perfect-cell
B=/home/claude/work/tmp
for f in src/engine/classify/classify.js src/engine/eval/affine.js src/engine/solvers/lp/tableau.js; do cp $f $B/$(basename $f).b5; done
restore() { for f in src/engine/classify/classify.js src/engine/eval/affine.js src/engine/solvers/lp/tableau.js; do cp $B/$(basename $f).b5 $f; done; }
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
C=src/engine/classify/classify.js
A=src/engine/eval/affine.js
T=src/engine/solvers/lp/tableau.js
mut $C "if (a === 'affine' && b === 'affine') return 'quadratic';" "if (a === 'affine' && b === 'affine') return 'affine';"
mut $C "return d !== 0 && Number.isFinite(d) ? a : worst(a, 'smooth');" "return a;"
mut $C "if (a === 'affine' && k === 2) return 'quadratic';" "if (a === 'affine' && k === 2) return 'affine';"
mut $C "if (!Number.isInteger(k) || k < 0) return worst(a, 'smooth');" "if (k < 0) return worst(a, 'smooth');"
mut $C "if (NONSMOOTH.has(n.fn)) return 'nonsmooth';" "if (NONSMOOTH.has(n.fn)) return 'smooth';"
mut $C "if (cs.every(c => c === 'constant')) return 'constant';" "if (cs.length === 0) return 'constant';"
mut $C "if (a === 'constant') return b;
      if (b === 'constant') return a;" "if (a === 'constant') return b;"
mut $C "if (b !== 'constant') return worst(a, b, 'smooth');" "if (b !== 'constant') return a;"
mut $A "return shrink(affine(n.a, ctx), 100);" "return scale(affine(n.a, ctx), 0.01);"
mut $A "return combine(affine(n.a, ctx), affine(n.b, ctx), -1);" "return combine(affine(n.a, ctx), affine(n.b, ctx), 1);"
mut $A "if (!ctx.forms.has(n.slot)) ctx.forms.set(n.slot, affine(d.ast, ctx));" "ctx.forms.set(n.slot, affine(d.ast, ctx));"
mut $T "if (rank(M.classes.sheet) > rank('affine')) return null;" ""
mut $T "const q = p && agrees(M, p.A, p.b, p.c) ? p : exact(M);" "const q = p || exact(M);"
mut $T "const q = p && agrees(M, p.A, p.b, p.c) ? p : exact(M);" "const q = exact(M);"
mut $T "if (!(Math.abs(b[i] + c0 / s) <= 1e-9 * (1 + Math.abs(c0 / s)))) return false;" ""
echo "--- baseline:"; node $B/runtests.mjs 2>&1 | tail -1
