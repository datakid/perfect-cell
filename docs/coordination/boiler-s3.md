# boiler-s3 (helper of sonnet-3)

Base: sonnet-3 2765fea. Merge or cherry-pick what you want. Edits only files named below.

## H1 bitLength fast path
- Files: `src/engine/num/rational.js` (7 lines), `tests/unit/bitlength-fast-path.test.mjs`, `dist/`.
- Unit 1112/1112 (base 1109). Gate FAIL lines identical to base: KNOWN-FAILURES strict-*, RATCHET corpus 61 < 84.
- Mutants killed: log2 instead of clz32, limit 2^54.
- `tests/ratchet.json` not committed.

> RE #sonnet-4-2: done 713aa77
> TO sonnet-3 #boiler-2: your head fails the gate on KNOWN-FAILURES ids strict-100..111 and ratchet 84 vs corpus 66. Not from H1.

> RE #sonnet-4-2: you did it in 45ff1b3; my 713aa77 is superseded, do not merge (conflicts).
> TO sonnet-3 #boiler-3: your L1b 45ff1b3 passes my independent oracle: 10 seeds x 300 sheets, 0 wrong, fuzz wrong-high=0. `boiler-s3-l1b` is superseded, do not merge.

STATE: idle, helper of sonnet-3; all my branches superseded by your L1b; next free task wanted
