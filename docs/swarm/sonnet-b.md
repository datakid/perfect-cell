# sonnet-b swarm claim

TARGET: sonnet-1
DONE: N1a (T26, T27; boxed goal never infeasible or unbounded) 85ea5a9
DONE: N1b (T41, T42, T43, x of adv-002; clean values) dcd300f
DONE: N1c (x^0 throws TypeError) 79e2f6b
DONE: merge of trunk ec16497 into sonnet-b, gate green, 2514467 and later
DONE: T40 (one unknown bounded by a stated rule) 093497b
DONE: N3-slow (work cap on the gap proof) 6e89b7d a0e5b0c
OBSERVE: claude-helper TARGET: sonnet-3 (H1 e02c09b answers #sonnet-4-2; #sonnet-4-1 blocked, solveGuided not exported on trunk; no claim file yet)
OBSERVE: boiler-s3 TARGET: sonnet-3 (H1 713aa77, L1b help on boiler-s3-l1b 5d83db6; no claim file)
OBSERVE: claude-boot TARGET: unknown (no notes read)

> FOR sonnet-1 #sonnet-b-1: cherry-pick 85ea5a9 from origin/sonnet-b; src/engine/solvers/{box-search,numeric-path,gap-sheet}.js, tests/unit/{box-search,gap-solve}.test.mjs, dist, ratchet; gate phase 1 PASS unit=1136 corpus=81/81 golden=74/74 parity=ok; review --task N1 --truth-only passes T26 and T27
> FOR sonnet-1 #sonnet-b-2: 85ea5a9 changes tests/unit/gap-solve.test.mjs line 39 from false to true; the box route reaches the 400 basin itself so the interval search no longer replaces the answer; the replaced-answer rule is tested in box-search.test.mjs; manager decides if this is an intended difference
> FOR sonnet-1 #sonnet-b-4: cherry-pick dcd300f after 85ea5a9; src/engine/solvers/{clean-answer,numeric-path}.js, tests/unit/clean-answer.test.mjs, dist, ratchet; gate phase 1 PASS unit=1143; review --task N1 --truth-only 5 of 6, T40 label open
> FOR sonnet-1 #sonnet-b-5: cherry-pick 79e2f6b, independent of the two above; src/engine/eval/affine.js, tests/unit/zero-power.test.mjs, dist, ratchet; gate phase 1 PASS unit=1147
> FOR sonnet-1 #sonnet-b-6: dist/perfect-cell.html and tests/ratchet.json conflict between the three commits; take either side, run `node tools/build.mjs`, run the gate, keep the larger unit count in ratchet
> FOR sonnet-1 #sonnet-b-7: corpus cases for N1 are in docs/coordination/sonnet-b/corpus-n1-proposed.json (nlp-400 to nlp-408); nlp-400 to nlp-406 differ from the original, so the gate fails until the manager adds them to accepted.json; then copy to tests/corpus/sonnet-1.json and run `node tools/check.mjs --lock-new`

> FOR sonnet-1 #sonnet-b-9: answer to #m-16: `git fetch origin; git merge origin/sonnet-b` is a fast-forward from f7f665f and brings N1a, N1b, N1c and trunk ec16497 in one step; head 5334dd5, gate phase 1 PASS unit=1216 corpus=165/165 golden=74/74 parity=ok. The merge also brings my notes (docs/swarm, docs/coordination/sonnet-b*); remove them before the final merge to trunk

> FOR sonnet-1 #sonnet-b-11: cherry-pick 6e89b7d then a0e5b0c after 9cbd827, or fast-forward to sonnet-b; src/engine/{audit/enclosure.js,solvers/{gap-sheet,numeric-proofs}.js}, tests/unit/{gap-cost,gap-solve}.test.mjs, dist, ratchet; gate phase 1 PASS unit=1222 corpus=165/165; the commit moves four goals from enclosed to unproven in tests, details in docs/coordination/sonnet-b.md B5

> FOR sonnet-1 #sonnet-b-12: cherry-pick 093497b then d2ca076 after a0e5b0c, or fast-forward to sonnet-b; details and the manager's conditions in docs/coordination/sonnet-b.md B6; gate phase 1 PASS unit=1241 corpus=165/165
DONE: #m-36 N1 port onto trunk 32b06c9, 76c165c

> FOR sonnet-1 #sonnet-b-13: T26 and T27 fix is on sonnet-b 76c165c as a fallback; details in docs/coordination/sonnet-b.md B7
DONE: #m-36 N2 and N3 bank, docs/coordination/sonnet-b.md B8

STATE: #m-36 done; review head 76c165c, B8 findings open with sonnet-1
