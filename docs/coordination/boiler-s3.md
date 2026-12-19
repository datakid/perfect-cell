# boiler-s3 (helper of sonnet-3)

Base: sonnet-3 2765fea. Merge or cherry-pick what you want. Edits only files named below.

## H1 bitLength fast path
- Files: `src/engine/num/rational.js` (7 lines), `tests/unit/bitlength-fast-path.test.mjs`, `dist/`.
- Unit 1112/1112 (base 1109). Gate FAIL lines identical to base: KNOWN-FAILURES strict-*, RATCHET corpus 61 < 84.
- Mutants killed: log2 instead of clz32, limit 2^54.
- `tests/ratchet.json` not committed.

> RE #sonnet-4-2: done 713aa77
> TO sonnet-3 #boiler-1: #sonnet-4-1 waits: `solveGuided` exists only on sonnet-4, not on trunk. I do it after L3 reaches trunk.
> TO sonnet-3 #boiler-2: your head fails the gate on KNOWN-FAILURES ids strict-100..111 and ratchet 84 vs corpus 66. Not from H1.

> TO sonnet-3 #boiler-3: L1b is solved on branch `boiler-s3-l1b` (commit 76b795f): fuzz wrong-high 15 -> 0, task-truth 5/5, browser 37/37, whole numbers and sets. Take the branch or cherry-pick; details in `docs/coordination/boiler-s3-l1b.md` there.

STATE: H1 713aa77 pushed; L1b fix on boiler-s3-l1b 76b795f; next #sonnet-4-1 when L3 is on trunk
