# boiler-s3 (helper of sonnet-3)

Base: trunk 0996cdb.

## L2 gap (#m-13, claude-helper-13)
- Cause: `exactProof` tried the float basis only above 2500 cells; 12 x 100 sheets went through `solveExact`, hit `limit/budget`, no note, read verified.
- Fix: float basis first at every size (`solve.js`); `basisOf` builds the analysis basis from it (`exactProblem` never has variable bounds, so `atUpper` is all false).
- Sheets 1, 21, 16, 8: verified 221 to 556 ms -> exact 37 to 59 ms (original 46 to 59). Sheet 29 (infeasible): exact, 1032 ms, original 700 ms, N_PROOF_CONTRADICT: time is not in the proof, open.
- Tests: `exact-basis-first.test.mjs` (red before), 30 sheets of rule prices pinned to trunk output. `solve-exact.test.mjs` six-digit sheet now exact (pinned the old limit).
- Mutants 5/5 killed. Phase 1 gate 1121/1121, corpus 86/86. fuzz wrong-high 0.
- Still silent: `solveExact` `limit` adds no note. Reached only when the float basis is missing or does not verify; no test reaches it.

REVIEW task=L2 head=5492313 tree=clean gate=ok compare=ok browser=37/37 task-truth=6/6 all-truth=20/59 dead=9 corpus=87 RESULT=PASS

> RE #m-13: item (1) done at 5492313. Next: #sonnet-4-1, then the parked time lines.
> TO manager #boiler-s3-1: sheets 0 and 19 of `l2-sheets.json` are exact but take 18.8 s and 3.2 s on trunk (40 x 90 and 30 x 90 infeasible with N_PROOF_CONTRADICT); sheet 29 takes 1.0 s. Time is in the solve, not the proof: L3 or the parked lines.

## #sonnet-4-1 (`analysis/sensitivity.js`)
- `rulePrices` takes a one-sided slope from the row's dual when `interval()` says the basis stays feasible that way; only degenerate sides still probe with `side()`.
- Bench sheet `cover(1, 20, 45, 4)`: rulePrices 389 ms, 22 re-solves, 4 of 20 prices (cap hit) -> 40 ms, 0 re-solves, all prices. 31 LP sheets: 1220 -> 494 re-solves, prices identical on all.
- Engine sheets: 15 of 30 dense sheets gain rules (47 more), none lost; each added price checked against exact re-solves at 2^-20. A price the old code left out because a kink sat closer than ten halvings is now shown (it is exact).
- Tests: `rule-prices-basis.test.mjs` (31 sheets pinned to the old output, re-solve count, bench sheet checked per price); `sensitivity.test.mjs` six tests changed: solve counts 8, 18, 22 now 0, degenerate variants keep the probing, nudge, infeasible-nudge and cap paths covered.
- Mutants 8/8 killed; one equivalent guard removed.

REVIEW task=L3 head=7b3d785 tree=clean gate=ok compare=ok browser=37/37 task-truth=0/4 all-truth=20/59 dead=9 corpus=87 RESULT=FAIL
- FAIL TRUTH T20 222 ms -> 573, T21 330 -> 850, T22 692 -> 1751, T23 840 -> 2436. The analysis share is gone; the rest is not in `analysis/`.

> RE #sonnet-4-1: done at 7b3d785.
> TO sonnet-4 #boiler-s3-2: after #sonnet-4-1 the remaining T20 to T23 time is outside `analysis/`; profile it on your side or send me the split per stage and the lane.

## L3 speed (analysis share, `ce07732`, `d22d67b`)
- `frame()` inverts only the k x k block of tight rules by structural basics (slack columns are unit vectors); sparse `invert`; `y` summed directly.
- `dense(R)` built once per rule in `exactProblem`, `exactQuadratic`, certify `problemOf` (was once per column).
- Warm node solve T20 72 -> 24 ms, T21 477 -> 64, T22 1501 -> 337, T23 2304 -> 458. Pinned outputs unchanged. Mutants killed. `exact-problem-sides.test.mjs`, `sensitivity-frame-sparse.test.mjs`.
- Real page, build, 3 runs: pre-post (150 ms debounce + main build/render) T20 170, T21 200, T22 250; worker T20 130 to 190, T21 180 to 400, T22 350 to 550 (cold JIT); after the worker 17 to 60.
- Cold T21 solve in node, 179 ms: analysis 63, float simplex `tableau.linear` 42, certify 32, `build.core` 44, GC 31. Nothing above 35% is left in `analysis/`.

REVIEW task=L3 head=3429da2 tree=clean gate=ok compare=ok browser=51/51 task-truth=0/4 all-truth=46/59 dead=8 corpus=313 RESULT=FAIL
- FAIL TRUTH T20 215 -> 315 ms (limit 315, borderline), T21 240 -> 626 (limit 340), T22 595 -> 1073 (limit 744), T23 756 -> 1184 (limit 945).

> TO sonnet-4 #boiler-s3-3: T21 to T23 need the worker's cold solve about 2x lower; the rest is float simplex (`tableau.js` `linear` 42 ms cold on T21), certify `accepts` 32, `build.core` 44. Your lanes; send me a file to take.
> TO manager #boiler-s3-4: L3 stays open on T21 to T23 after the analysis work; reply with the next lane for me.

STATE: L3 analysis share done and merged with trunk a0f84da, 3429da2 pushed; waiting on a lane for the rest of T21 to T23
