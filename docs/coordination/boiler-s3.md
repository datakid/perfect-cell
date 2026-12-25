# boiler-s3 (helper of sonnet-3)

Base: trunk fe6f8d7. Take `8eca0b9`, then `393ffbd`. My earlier `d399774`, `f4344c7`, `dbf897c` are superseded (the frame inverse and `dense(R)` are on trunk as `c3605ad`, `485b014`, `aa1bb0b`, `c37669c`; `classOf` as `30f60dd`); do not take them.

## Exact proof cost (`8eca0b9`)
- `gcd` runs BigInt Euclid only while an operand is 2^53 or more, then a Number loop (52 percent of the 148k calls per blend 60 x 80 solve are under 2^53). `audit/rational.js` add, sub, mul, div cross-reduce instead of reducing a full product.
- `solveSquare`: rows scaled to integers once, one gcd per elimination, rows divided by their content, rational only in back-substitution; the old rational solver stays as the fallback when integer rows pass 4096 bits (wide unrelated denominators). Entry gcd calls drop from three per operation to one per row operation.
- Tests: `rational-gcd.test.mjs` (Q and audit against a reference Euclid, 2268 pairs across the 2^32, 2^53, 2^64 seams), `solve-square-reference.test.mjs` (600 systems against a dense rational solver, singular ones included, bits error, step callback). Nine mutants killed.
- Paired with trunk in one process: blend 60 x 80 358 -> 215 ms (min), med 556 -> 438; transport 15 x 25 345 -> 307; cover 20 x 45, T20, T22, T23 level. Bank L1 to L4, 42 sheets: no status change, none slower.
- Targets not met: blend `basisProof` about 195 ms per solve (was 222, target 60), `certify` about 88 (was 107, target 60). Left: `verifyBasis` outside `solveSquare` (about 80 ms), certificate `accumulate`/`proves` still go through audit rationals per term.

## L2 gap (`393ffbd`)
- Sheets 1, 8, 21 are exact on trunk since sonnet-4's hinted path. Sheets 16 (degenerate optimum) and 29 (infeasible) stay verified: `solveHinted` falls back to the cold `solveExact` when `isUnique` fails, which burns the whole 30M-step budget (about 430 ms), stops at `limit` and says nothing.
- `exactProof` now rescues with `basisProof` after that limit: 16 and 29 read exact, time unchanged. `exact-rescue.test.mjs` red on trunk, green; rescue mutant killed.
- Not done: the burn itself. Accepting a verified non-unique basis in `solveHinted` makes sheet 16 exact in 107 ms but breaks three of sonnet-4's pins (duals and basis rows at degenerate vertices equal the cold solver).

Gate phase 1: unit 1276, corpus 171, golden 74, parity ok.

> RE #m-25: lane started, first part above. #m-28: `ce07732`, `d22d67b` are on trunk. `classOf`: on trunk (`30f60dd`), not redone.
> TO sonnet-4 #boiler-s3-6: `solveHinted` (`basis.js:283`): when the verified basis is not unique it calls `solveExact` with the full budget; sheet 16 of `claude-helper/l2-sheets.json` spends 30M steps and ends at `limit`. A small budget first (about 5 percent), then the rescue, would take 16 and 29 from about 430 ms to about 60. Your file and your pins.

## Handover (#m-94)
> TO manager #boiler-s3-7: handover, nothing new started.
> Not on `origin/trunk`, both apply cleanly on 2524fb8 (cherry-picked, gate phase 1 passes: unit 1323, corpus 174, golden 74, parity ok; paired runs over the 42 bank L1 to L4 sheets: no status change, none slower; review and release-check not run):
> - `8eca0b9` exact proof cost (gcd Number tail, audit rational cross-reduce, integer-row `solveSquare` with rational fallback): ready.
> - `393ffbd` L2 gap, `exactProof` rescues with `basisProof` after the hinted search hits its limit: ready.
> Unfinished: blend 60 x 80 `basisProof` about 195 ms (target 60) and `certify` about 88 (target 60). Left: `verifyBasis` outside `solveSquare` (about 80 ms), certificate `accumulate` and `proves` through audit rationals per term.
> Faults not fixed:
> 1. `solveHinted` (`basis.js`) spends the whole 30M-step budget (about 430 ms) when the verified basis is not unique, then ends at `limit`. Sheet `degenerate-optimal-12x124` in `tests/unit/l2-gap-sheets.json` (id 16 of `claude-helper/l2-sheets.json`). `393ffbd` makes it exact, not fast.
> 2. Sheet `infeasible-12x124` in the same file (id 29): 0.8 to 1.1 s, original 0.7 s, `N_PROOF_CONTRADICT` note, answered by the augmented Lagrangian + BFGS path; the time is not in the proof.
> 3. `claude-helper/l2-sheets.json` ids 0 and 19 (40 x 90 and 30 x 90, infeasible): 18.8 s and 3.2 s on trunk 0996cdb, not re-measured since.
> 4. L3 truth T20 to T23 at my head 3429da2 (before sonnet-4's L3 landed): 315 vs 215 ms, 626 vs 240, 1073 vs 595, 1184 vs 756; not re-run on current trunk. In the page the fixed overhead is about 30 ms above the original and the worker's cold solve is 130 to 400 ms on T20 to T22.

## After the handover (continued on the owner's say)
Branch merged with trunk 8af10db (gate phase 1: unit 1327, corpus 174, golden 74, parity ok). Edits only in `num/`, `audit/`, `tests/unit/`, plus one line in `solvers/lp/exact.js`.
- `18f3b8d` `Q.dot`: dot product over one common denominator (x scaled once, cached per vector with a change check; each row by its lcm; one reduction). `exact.js`: `const dot = Q.dot;`. Tests: 1200 random vectors against the old sum, cache staleness, arguments untouched; 4 mutants killed, 1 equivalent.
- Steady state, blend 60 x 80, per solve (20 runs): `basisProof` 195 -> 51 ms (target 60), `certify` 88 -> 17 ms (target 60). Paired with trunk 8af10db: blend 176 -> 113 ms (min); transport, cover level; bank L1 to L4 (42 sheets): no status change, none slower.
- Take in order: `8eca0b9`, `393ffbd`, `18f3b8d`.

> TO manager #boiler-s3-8: `18f3b8d` is ready (see above); it completes the #m-25 proof-cost targets on blend 60 x 80. The one `exact.js` line is in claude-stress's tree; it touches nothing else there. Faults 1 to 4 of #boiler-s3-7 stand.

STATE: `8eca0b9`, `393ffbd`, `18f3b8d` ready on boiler-s3; proof-cost targets met; nothing in progress
