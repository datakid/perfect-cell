#!/bin/bash
cd /home/claude/work/perfect-cell
B=/home/claude/work/tmp
cp src/engine/model/build.js $B/build.bak; cp src/engine/diagnostics.js $B/diag.bak
restore() { cp $B/build.bak src/engine/model/build.js; cp $B/diag.bak src/engine/diagnostics.js; }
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
  echo "${2:0:68}  ->  $r"
  restore
}
Bd=src/engine/model/build.js
Dg=src/engine/diagnostics.js
mut $Bd "facts.plain.get(o.key) !== 1" "facts.plain.get(o.key) !== 2"
mut $Bd "S.claimed.has(o.key) || has(CONST, o.key)" "has(CONST, o.key)"
mut $Bd "if (!diagnostics.some(d => d.severity === 'error')) {" "if (true) {"
mut $Bd "const known = key => facts.plain.has(key) || S.claimed.has(key);" "const known = key => facts.plain.has(key);"
mut $Bd "if (n.t === 'mul' && n.callLike) return visit(n.b, line);" "if (false) return visit(n.b, line);"
mut $Bd "if (defs.has(s) && !want.has(key)) note(" "if (false) note("
mut $Bd "if (obj) note(diag('W_GOAL_SUPERSEDED'" "if (false) note(diag('W_GOAL_SUPERSEDED'"
mut $Bd "n: defs.get(s).line + 1" "n: defs.get(s).line"
mut $Bd "if (core(candidate, false).err < 0)" "if (true)"
mut $Bd "const d = (hints && reserved(i)) ||" "const d = (false && reserved(i)) ||"
mut $Bd "if (v === '<' || v === '>') {
        strict = true;" "if (v === '<') {
        strict = true;"
mut $Bd "note(diag('I_CYCLE_AS_EQUATION', d.line, d.span[0], d.span[1]));" ""
mut $Bd "const at = obj ? obj : cons.find(c => !holds(c, E)) || cons[0]" "const at = obj ? obj : cons[0]"
mut $Bd "if (e.code === 'E_TOLERANCE_TWICE') return fix('Delete line', i, 0, lines[i].length, '');" ""
mut $Bd "while (end > 0 && /\s/.test(line[end - 1])) end--;" ""
mut $Dg "const limit = w.length <= 4 ? 1 : 2;" "const limit = 2;"
mut $Dg "if (lc === w) continue;" ""
mut $Dg "return best <= limit && found.length === 1 ? found[0] : null;" "return best <= limit ? found[0] : null;"
mut $Dg "if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);" ""
echo "--- baseline:"; node $B/runtests.mjs 2>&1 | tail -1
