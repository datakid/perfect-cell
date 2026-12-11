#!/bin/bash
cd /home/claude/work/perfect-cell
B=/home/claude/work/tmp
cp src/engine/parse/statements.js $B/st.bak; cp src/engine/parse/phrases.js $B/ph.bak; cp src/engine/parse/lexer.js $B/lx.bak
restore() { cp $B/st.bak src/engine/parse/statements.js; cp $B/ph.bak src/engine/parse/phrases.js; cp $B/lx.bak src/engine/parse/lexer.js; }
mut() {
  f="$1"
  python3 - "$f" "$2" "$3" <<'PY'
import sys
p,a,b=sys.argv[1:4]
s=open(p).read()
if a not in s: sys.exit(3)
open(p,'w').write(s.replace(a,b,1))
PY
  if [ $? -ne 0 ]; then echo "$(basename $f): [find text missing] ${2:0:50}"; return; fi
  r=$(timeout 120 node $B/runtests.mjs 2>&1 | tail -1 | cut -c1-40)
  echo "$(basename $f): ${2:0:50}  ->  $r"
  restore
}
mut src/engine/parse/statements.js '(?:by changing|by varying' '(?:by changing|by vary'
mut src/engine/parse/statements.js '(?:make\s+)?(.+?)' '(?:make\s+)(.+?)'
mut src/engine/parse/statements.js 'm.indices[2][0], t.length, out)' 'm.indices[2][0] + 1, t.length, out)'
mut src/engine/parse/statements.js "k: 'ask', name: m[1].toLowerCase()" "k: 'ask', name: m[1]"
mut src/engine/parse/statements.js "if (m[0].toLowerCase() === 'and') continue;" "if (m[0] === 'and') continue;"
mut src/engine/parse/statements.js 'src = keep(src, 0, m[1].length);' 'src = keep(src, 0, m[1].length + 1);'
mut src/engine/parse/statements.js "if (q.length === 3) return { k: 'obj'" "if (q.length === 2) return { k: 'obj'"
mut src/engine/parse/phrases.js '\bplus\b' '\bplux\b'
mut src/engine/parse/phrases.js '(?:is |are )?(?:greater than or equal to' '(?:greater than or equal to'
mut src/engine/parse/phrases.js '[/\s*\bcubed\b/gi, '"'"'^3'"'"']' '[/\bcubed\b/gi, '"'"'^3'"'"']'
mut src/engine/parse/phrases.js 'const lead = code.length - code.trimStart().length;' 'const lead = 0;'
mut src/engine/parse/lexer.js 'if (/\s/.test(text[i])) { i++; continue; }' "if (text[i] === ' ') { i++; continue; }"
mut src/engine/parse/lexer.js 'PAIRS.has(text.slice(i, i + 2))' 'false'

echo "--- restored baseline:"; node $B/runtests.mjs 2>&1 | tail -1
