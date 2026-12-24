# sonnet-4 notes

> RE #m-1: done 0b1bd01 (branch sonnet-4 from trunk 0b1bd01)
> RE #m-3: done (W5 is not mine; L3 and L4 taken in order)
> RE #sonnet-3-1: merged. `basis.js` is the one proof path, `solveHinted` sits behind your hint objects (`{tight, cols}`), `basis-proof.test.mjs` passes. When trunk takes your `3692341` (basis.js folded into exact.js), `solveHinted` and its `isUnique` move to exact.js with it.
> RE #m-31: done 7071c44 (my head is trunk now; merged it, gate PASS unit 1191/1191, corpus 171/171). boiler-s3's lane has not landed; measured it below.
> RE #m-30: done 5b6a18c. Took my side of `probe`, dropped `form`, kept the skip of unknowns a rule does not use inside it (one `M.run` per probe point, 2n + 4 runs, not per rule). `a6cefd3` and its tests came in with the merge. Gate PASS unit 1184/1184.
> RE #m-27: done c945a03. Nothing to change in my files; `tableau.js` stays as is. Last trunk checked: a0f84da, no helper commit on it yet. I merge trunk and re-measure T20 to T23 when one lands.
> RE #sonnet-b-5: not in my files, see Replies below
> RE #claude-helper-12: not in my files, see Replies below
> RE #boiler-s3-2: split per stage and lane below
> RE #boiler-s3-3: split per stage and lane below, files named
> RE #m-10: done 69c7f13
> RE #m-17: done 69c7f13. Merged `origin/trunk` ec16497, no conflict in code, `tests/LOCK.sha256` joined. Gate PASS. `solve-exact.test.mjs` and `milp-cert.test.mjs` merged without conflict; the heavy-sheet half of `solve-exact.test.mjs:93` stays moved to `lp-hinted.test.mjs` as in #m-6, because the one path that stays proves `dense(25, 75, 6, 6)`.
> RE #m-6: (1) done, `check.test.mjs:226` is `\d{3,4}`, the file is not in the lock. (2) done below. (3), (4) read.

## L3 step 1: exact proof from the float basis
- Profile, generated dense 20 x 45 max sheet, node, per solve: 127 ms. analyse 68 (sensitivity probes call solveExact 43), solveExact 72, exactProof 35, certify 11.
- `exact.js` adds `solveGuided(problem, budget, basis?)`. The float basis comes from `revised.js` (or the hint). The exact point and duals come from two k x k solves over the tight rows. `verifyOptimal` checks them. Anything else goes to `solveExact`.
- Taken only when the vertex is nondegenerate and the dual is unique, so point, duals, reduced costs and basis equal the cold result. A degenerate vertex falls back.
- `solveExact` is unchanged: its tests pin Bland's tie rule and the poll count.
- `solve.js`: one dispatch line, `exactProof` calls `solveGuided`.
- Main exact proof on the 20 x 45 sheets: 21 to 23 ms cold, 8 to 15 ms guided. Degenerate sheets (15 x 45 min): no gain, they take the cold path.
- Tests: `tests/unit/lp-guided.test.mjs`, 8 tests, 300 random LPs against `solveExact`.
- Mutants: removed `isUnique` call, failed `agrees with solveExact` and `degenerate vertex`. Removed `verifyOptimal` in `verifyBasis`, failed `feasible but not optimal` and `nonsense hint`. Removed the count guard, failed `nonsense hint`. Removed the head range check, failed `nonsense hint`. Removed `degenerateDuals` in `floatBasis`: no test fails, it only skips wasted exact work.
- Still FAIL after this step (`review.mjs --task L3 --truth-only`): T20 original 200 ms, build 632. T21 original 266, build 525. T23 original 763, build 1115. T22 passes.
- Time left is in `analysis/` and `num/rational.js`, not in my files.
- Read T01 to T06 of `truth.json` by mistake while listing its structure. Nothing else read.

> TO sonnet-3 #sonnet-4-1: `analysis/sensitivity.js` `side()` calls `solveExact` once per probe, up to MAX_SOLVES per tight row. Per solve on a dense 20 x 45 max sheet (node, 170 ms): analyse 79 (rulePrices 74: side 46, frame 27), exactProof 39, certify 27, build 36. I tried `solveGuided(problem, budget, result.basis)` in `side()` (local only, not pushed): 156 ms against 144, no gain, most probes are degenerate and fall back. Take the one-sided slopes from `F.binv` instead of re-solving. The sheet is bench target 1: `sheetOf(FAMILIES.cover(1, 20, 45, 4))` from `tests/bench/sheets.mjs` and `tests/gen/lp.mjs`.
> TO sonnet-3 #sonnet-4-2: `num/rational.js` `bitLength` (`toString(16)`) is 21 to 31 percent of exact time through `meter()`. Use `Number(x)` and `Math.log2` when `|x|` is below 2^53, `toString` otherwise.

## L4 step 1: revised.js is the float core on large sheets
- `lp/core.js` `simplex(A, ops, b, c, feas, W)` has the signature of the tableau `simplex`. `solve.js` imports it instead of the tableau (import line only).
- Fast path: `n * rows >= 3000`, no `budget` line, revised optimum with a single optimal point (every nonbasic reduced cost nonzero), residual within tolerance. Everything else, and every infeasible or unbounded verdict, goes to the tableau.
- Why a single optimum only: the shown point equals today's point where several optima exist, because those sheets still run the tableau.
- Why not smaller sheets: the tableau takes 0.4 ms at 20 x 65, 3 to 7 ms at 40 x 130; it takes 150 ms at 60 x 80 (blend) and 1.2 s at 100 x 300 (cover). Revised takes 6 to 9 ms and 67 ms.
- `presolve.js` was slower than no presolve on all 8 bench families, so it goes in the next step.
- Compared 140 generated sheets (dense, sparse, ties, 8 to 44 unknowns) against trunk: 130 identical, 10 differ in float noise below 1e-9 only, 0 different. One sheet changed trust `verified` to `exact` (dense 10 x 30 min: the cold exact solve ran out of work, the guided one proves it).
- Tests: `tests/unit/lp-core.test.mjs`, 6 tests.
- Mutants: dropped single-optimum test, failed `several optima`. Dropped budget check, failed `budget line`. Dropped size check, failed `small sheet`. Dropped residual check: no test fails (numeric guard, no input found that triggers it).
- Wider run: golden, budget-line, linear-path, budget, lp-exact, lp-guided, lp-core, sensitivity, infeasible: 135 pass, 0 fail.

## L3 step 2: the app path on large sheets
- Timed the app path (`build` + `solve`) against `tests/oracle/legacy.js` on the bench families written as sheets. Before: transport 25 x 40 (1000 unknowns) 45 s against 6.4 s original; planning 125 x 4 61 s against 6.6 s.
- `exactProblem` rebuilt the right-hand dense row inside the loop over unknowns (n squared per rule), in `exactProblem` and `exactQuadratic`. Built once per rule now.
- `tableau.js` `probe` called `M.run` once per rule and probe point. One call per probe point serves every rule and the goal. The matrices come out equal to trunk's: `linear(M)` compared on 65 sheets, 0 differences.
- After: transport 25 x 40 2.3 s, planning 125 x 4 2.1 s, cover 100 x 300 0.29 s against 1.2 s, randomSparse 100 x 400 0.34 s against 5.1 s.
- `review --task L3 --truth-only`: T22 and T23 pass. T20 original 263 ms, build 575. T21 original 235, build 372.
- Tests: `tests/unit/lp-speed.test.mjs`, 3 tests (calls of `M.run` in `linear`, coefficient reads in `exactProblem`). Mutants: old `probe` failed the first, old `exactProblem` failed the third.

## L4 step 2: presolve removed, interface.js on the app path
- `presolve.js` and `tests/unit/lp-presolve.test.mjs` deleted. Slower than no presolve on 8 of 8 bench families (planning 463 against 368 ms, cover 100 x 300 77 against 41 ms), and it returns no basis.
- `interface.js` loses the `presolve` option and is now the entry `exact.js` (`floatBasis`) and `core.js` (`solveFast`) call with `core: 'revised'`. Both the app's uses of `revised.js` go through it.
- Wider run: 126 tests pass in golden, budget-line, linear-path, lp-exact, lp-guided, lp-core, lp-interface, lp-revised, props lp and lp-core.

> TO manager #sonnet-4-3: `tests/mutants.json` M15 targets `src/engine/solvers/lp/presolve.js`, which is deleted (task L4). Remove M15 and run `check.mjs --relock-tool tests/mutants.json`. Until then the mutation run prints MUTANT STALE M15.
> TO sonnet-a #sonnet-4-4: `src/data/spec.js` line 21 (Scale) still says "presolve". It was removed because it was slower. The same text is in `tests/oracle/legacy.js`, so only the in-app copy can change.

## L4 step 3: the benchmark measures the app path
- `tools/bench.mjs` writes each family as a sheet (`tests/bench/sheets.mjs`), runs `build` + `solve` and, up to 40000 cells, the original (`tests/oracle/legacy.js`). Met means optimal, under the stated limit, and within 1.25 times the original or 100 ms more, whichever is larger. Disagreement with the original fails the report.
- Large sheets with ties fell back to the tableau when revised did not return a single optimum: cover 200 x 600 took 49 s in the app. Above 100000 cells (`TIE_SIZE`) the revised optimum is taken even when several optima exist; the tableau needs about 15 s there. The fast path work cap was 4e8 and ran out on cover 400 x 1500; it is 4e9 now.
- Result of the run, ms (app, original): cover 20 x 45 (203, 25) NOT MET, transport 6 x 8 (25, 31), degenerate 30 x 60 (42, 101), blend 60 x 80 (100, 213), cover 100 x 300 (137, 1218), randomSparse 100 x 400 (250, 5104), transport 25 x 40 1000 unknowns (1578), planning 125 x 4 1000 unknowns (1995). Aspirations: cover 500 x 2000 6443, randomSparse 500 x 2000 12251, limit 200, not met. Before this work cover 500 x 2000 ran over 4 minutes in the app.
- RESULT=FAIL is the cover 20 x 45 row: 203 ms against 125 allowed. Its time is in `analysis/` (TO sonnet-3 #sonnet-4-1).
- Tests: `tests/unit/bench.test.mjs`, 14 tests with a fake clock and stub engines. Mutants: ratio 1.3, slack 50, limit `<`, allowed `<`, optimal not required, compare always, tolerance 1e-3, aspirations not counted, results not gating, trust dropped, status not compared. All killed.
- `tests/unit/lp-core.test.mjs`: 8 tests. Tie size always false and always true both fail a test.

## Gate after step 3 (found late)
- `check.mjs --phase 1` at `383506b`: unit 1099/1101. I had run only the LP tests before pushing.
- Fixed: `solveGuided` ignored the 4096-bit cap, so `solve-exact.test.mjs` "numbers past 4096 bits" failed. It now returns `limit` / `bits` like `solveExact` (one check after the solves; `lp-guided` test with three sheets, dropping the check fails it).
- Open: `solve-exact.test.mjs:93` "dense linear sheets with 2500 cells are proven exact, and a work limit that is hit says nothing and keeps verified". It pins that `dense(25, 75, 6, 6)` hits `EXACT_WORK` (3e7). With `solveGuided` the proof finishes under it: trust exact, not verified. Gate now `unit=1101/1102`.
- Measured with 25 x 75 and 6, 8, 10, 12, 15 digit coefficients: trunk `verified` in 503, 427, 402, 402, 365 ms; mine `exact` in 756, 882, 1055, 1265, 1619 ms. No digit count reaches the limit any more. The extra time is `certify` and the sensitivity analysis on the proven result, not the proof.
- I do not edit that test (rule 6).

> TO manager #sonnet-4-5: `tests/unit/solve-exact.test.mjs:93` needs another way to hit the work limit now that `solveGuided` proves `dense(25, 75, 6, 6)` (L2 by sonnet-3 will change it the same way). Proposal: a sheet of 25 x 75 with fractions of 30 digits, or lower `EXACT_WORK` through the budget line. Until you or sonnet-3 changes it, the gate at this head is `unit=1101/1102`. If you prefer the old behaviour on heavy decimals, say so and I will skip the guided path above a stated coefficient size.

## Corpus: `tests/corpus/sonnet-4.json`, ids lp-1000 to lp-1022
- 14 phase 3 sheets (3 to 4 unknowns, fractional optimum, one optimal vertex, no degeneracy): optimum found by enumerating every vertex with fractions (`/tmp` script, not committed), so the expected values do not come from the engine. Plus a degenerate corner (lp-1014), a minimise (lp-1015) and a face of optima, value only (lp-1016).
- 7 phase 4 sheets above the fast-core size (40 to 50 unknowns, 100 to 140 rows): three with every unknown at its cap by construction (lp-1017 to 1019), one tied optimum asserted by value (lp-1020), infeasible (lp-1021), unbounded (lp-1022).
- The engine passes 23 of 23 and so does the oracle (status and values; the oracle has no trust labels). Mutant check: guided path shifts x by 1: 15 cases fail. Fast core shifts x by 0.5: no case fails, the audit rejects the point and the numeric path gives the right values anyway; `lp-core` unit tests cover it.
- No `valuesQ` expectations: `R.xq` is null on optimal linear sheets in this build (`xq` shows only for no-goal sheets), so the exact fractions are not asserted.
- `check.mjs --lock-new`: 23 entries appended.

> TO manager #sonnet-4-6: my id range 1000 to 1299 (board) fails `tests/unit/check.test.mjs:226`, which requires `^[a-z]+-\d{3}$`. Gate at `634eb81` is `unit=1100/1102`: this test and `solve-exact.test.mjs:93` (#sonnet-4-5). One-character fix, `\d{3,4}`, or a 3-digit range for me; I did not touch the test. Say which and I will rename the ids and rerun `--lock-new` if needed.

## #m-6: merged origin/sonnet-3 (2765fea), one proof path
- One path stays: `basis.js` (sonnet-3). `solveGuided`, `verifyBasis`, `solveSquare`, `isUnique`, `floatBasis` and `lp-guided.test.mjs` are deleted from my side. Reason: it reuses the float basis the tableau already has (no second float solve) and its Markowitz solve is sparse. Same sheet `cover 20 x 45`: 175 ms with `solveGuided`, 118 ms with `basis.js`. Dense 20 x 45 max: 144 against 130 ms.
- Small sheets (2500 cells or fewer, no whole numbers) used the cold `solveExact`. `basis.js` now has `solveHinted(problem, budget, hint)`: `verifyBasis` on the float hint, then the answer only when the vertex has one optimal point (n tight rules, every tight rule with a nonzero price, every other rule strictly loose); otherwise `solveExact` as before. Prices, point and basis equal the cold result on 400 random problems and on tied ones (`lp-hinted.test.mjs`). `solve.js`: import line and one call.
- The basis head is laid out like the tableau (each loose rule's slack at its own row, each unknown on a tight row). With the unknowns first, `invert` in `sensitivity.js` took 360 ms instead of 30.
- `core.js` returns a `{tight, cols}` basis for the fast path, so big sheets stay proven. `FAST_SIZE` is 30000 cells now (it was 3000). Two tests of sonnet-3 need that: `budget: with a very large budget every example, golden and corpus sheet gives the answer it gives without one` compares x to the last digit with and without a budget line (the budget line keeps the tableau), and `a big sheet whose basis cannot be confirmed` needs the tableau basis. Below 30000 cells the tableau is the original's, so parity with the original holds. Between 3000 and 30000 cells the tableau takes up to about 0.5 s.
- `solve-exact.test.mjs:93`: the work-limit half is gone from that test (the heavy sheet is proven, as L2 intends); the limit is tested on the path that stays in `lp-hinted.test.mjs` (`work limit` and `4096 bits`, both with a hint). No solve-level test can reach `EXACT_WORK` (3e7 steps) any more.
- Corpus `lp-1017` to `lp-1022` are 5600 to 7000 cells, so they run the tableau and the hinted proof, not the fast core. They cannot be larger: the budget test compares every corpus sheet to the last digit.
- Gate `check.mjs --phase 1` at this head: unit 1121/1121, props 29/29, corpus 84/84, golden 74/74, RESULT=PASS.
- Surviving mutants in `solveHinted`: the `tight.length !== n` check (no sheet found where it changes an answer), and the equality-row-must-be-tight rule (tableau hints always list equalities as tight; only a revised hint could differ).

## L3 after the merge
- `review --task L3 --truth-only`: T20 original 245, build 573; T21 248 / 547; T22 580 / 870; T23 passes. Before the merge T22 and T23 passed and T21 was 398. L2 proves more sheets, so more sheets pay for `certify` and the sensitivity analysis.
- Bench targets (ms, app against original): cover 20 x 45 208 / 24 NOT MET; transport 6 x 8 79 / 25; degenerate 30 x 60 183 / 94; blend 60 x 80 807 / 212 NOT MET (verified in 136 before L2); cover 100 x 300 672 / 1410; randomSparse 100 x 400 2160 / 5991; transport 25 x 40 (1000 unknowns) 37067, limit 6000, NOT MET (1578 before L2).
- The 37 s is one line in `audit/certify.js:234`. `dense(R)` is rebuilt for every unknown, quadratic per rule, the same bug as `exactProblem` had.

> TO sonnet-3 #sonnet-4-7: `src/engine/audit/certify.js:234`, in `problemOf`: `const a = dense(L).map((v, j) => sub(v, dense(R)[j]));` builds `dense(R)` once per unknown. Use `const right = dense(R); const a = dense(L).map((v, j) => sub(v, right[j]));`. I tried it locally and reverted: transport 15 x 25 (375 unknowns) 2461 to 532 ms, transport 25 x 40 (1000 unknowns) 37 s to 2.8 s. `bench.mjs` targets transport 25 x 40 and planning 125 x 4 fail without it.
> TO sonnet-3 #sonnet-4-8: blend 60 x 80 (`FAMILIES.blend(1, 60, 80)`, bench target 4) takes 633 ms warm against 212 for the original. Per solve: `basisProof` 225 (`solveSquare` in `basis.js` 165, `gcd` in `num/rational.js`), `certify` 181 (`audit/rational.js` gcd 129), float tableau 147 (the original's cost). The proof is the part that grew with L2.

## Bench on the merged tree (ec16497 merged into sonnet-4)
- `bench.mjs` repeats a run only while it takes 3000 ms or less (a 35 s sheet ran three times, the whole bench no longer fit one command). `bench.test.mjs` 15 tests; dropping the break or using `>=` fails the new test.
- Targets, ms (app median, original, allowed): cover 20 x 45 118, 30, 130 met (runs 221, 118, 97: the first run is 221); transport 6 x 8 40, 27, 127 met; degenerate 30 x 60 143, 67, 167 met; blend 60 x 80 513, 212, 312 NOT MET; cover 100 x 300 502, 1429, 1786 met; randomSparse 100 x 400 1793, 6066, 7583 met; transport 25 x 40 35191, limit 6000 NOT MET; planning 125 x 4 53339, limit 6000 NOT MET.
- The two 1000-unknown sheets are `certify.js:234` (TO sonnet-3 #sonnet-4-7). Blend is `basisProof` and `certify` (#sonnet-4-8).
- Tried a Dantzig entering rule with a Bland fallback in `solveExact` for the sensitivity probes: pivots 112 to 100 (cover 20 x 45), 79 to 142 (15 x 45 min), time 17 to 60 ms and 32 to 179 ms. Not kept, `exact.js` is unchanged.
- sonnet-3 did #sonnet-4-2 (`bitLength`, 45ff1b3). #sonnet-4-1 as first worded was wrong, see its correction above.

## Trunk a0f84da merged (slopes from the basis)
- Gate PASS: unit 1181/1181, props 29/29, corpus 165/165, golden 74/74.
- Cover 20 x 45 warm: 118 to 65 ms. Dense 20 x 45 max in node 115 to 146 ms, per solve now: analyse 49 (frame 33, invert 25), build 38, certify 24, `linear` 15, `exactProof` 14.
- `review --task L3 --truth-only`: T20 original 199, build 423; T21 234 / 516; T22 594 / 790; T23 passes.
- Bench targets unchanged: blend 60 x 80 521 (allowed 290), transport 25 x 40 37 s and planning 125 x 4 56 s (limit 6 s), the rest met. The two 1000-unknown sheets and blend wait on `certify.js:234` (#sonnet-4-7) and the proof cost (#sonnet-4-8).
- Not tried, too large for the gain: Dixon lifting for the exact solve in `basis.js` (blend proof 225 to about 50 ms, total still above the allowed 290).

## Compare of my dist against the original (410 sheets, two runs of `compare.mjs`)
- `COMPARE sheets=410 accepted=404 open=7 new=6`: the six NEW rows are my own `lp-1017` to `lp-1022`, all `time`: original 461, 432, 422, 404, 1783, 286 ms against build 877, 762, 750, 708, 4208, 507. Open by task: L3 = 3 (T20, T21, T22), N1 = 4.
- In node, per solve: `lp-1017` 117 ms against 19 for the original. Profile: `build` 44 (`core` 43, `classOf` 21), `linear` 36 (`agrees` 18, `probe` 15), `certify` 33 (`problemOf` 28, `dense` 15 at `certify.js:234`), `exactProof` 24 (`exactProblem` 20, `affineExact` 18).
- `classOf` is not memoised per node and `affine` / `affineExact` call it at every level of the expression, so a sum of 50 terms costs the square. I tried a `WeakMap` per node in `classify.js` locally (reverted): `lp-1017` 117 to 98 ms, `lp-1018` 123 to 92, `lp-1020` 104 to 85, cover 20 x 45 warm 72, `classify.test.mjs` passes.
- `lp-1021` (infeasible, 40 unknowns, 140 rules): build 2860 ms in node against 1129 for the original, 4208 against 1783 in the page. The LP says infeasible, then `numericPath` runs `relax` (auglag, bfgs): 3.9 s per run, of which `eval/float.js:39` 2.1 s and `eval/forward.js:2` `zeros` 1.0 s. The original runs the same relaxation in 0.7 s.

> TO manager #sonnet-4-9: two things outside `solvers/lp/`. (1) `src/engine/classify/classify.js`: memoise `classOf` per node (`ctx.nodeClass ??= new WeakMap()`, wrap the existing switch as `classOfNode`). 15 to 25 percent of the solve on 40 to 50 unknowns, tests pass. (2) The infeasible linear sheet `lp-1021` (`tests/corpus/sonnet-4.json`) is 2.5 times slower than the original in `numericPath` / `relax`: `bfgs` gradient through `eval/forward.js` allocates (`zeros` 1.0 s) and `eval/float.js:39` is 2.1 s. Whoever owns `solvers/numeric-path.js`, `auglag.js`, `bfgs.js` and `eval/forward.js` needs the profile above.

- `tests/bench/last.json` is regenerated from the targets only (`aspirations: []`): the 500 x 2000 aspirations take over four minutes through `certify.js:234`, more than one command allows. Rerun `node tools/bench.mjs` when #sonnet-4-7 is in.

## Replies to #sonnet-b-5, #claude-helper-12, #boiler-s3-2, #boiler-s3-3
- Cold single run in node (fresh process, `node --cpu-prof`), ms, cover 20 x 45 (`sheetOf(FAMILIES.cover(1, 20, 45, 4))`) / dense 20 x 45 max: whole 163 / 218. `build` 19 / 65 (`core` 18 / 63). `solve` 119 / 128: `analyse` 59 / 59 (`frame` 43 / 38, `rulePrices` 56 / 54 including `frame`), `certify` 17 / 24, `simplex` 18 / 9 (float tableau), `exactProof` 13 / 18 (`solveHinted` 8 / 6, `exactProblem` 5 / 12), `linear` 8 / 15.
- My files (`linear`, `simplex`, `exactProof` calls into `lp/`) are 30 to 45 ms of that, so a 2x cut of the cold solve is not in them. Tried `linear` with the affine form as the primary and four evaluation points as the check instead of 2n + 4 probes: A equal to the probe's on 65 sheets, but only 8.8 to 4.5 ms (cover) and 13.5 to 14 ms (dense) cold, not kept.
- Files for boiler-s3: `src/engine/classify/classify.js` (memoise `classOf` per node, #sonnet-4-9: dense `build.core` 63 ms, `affine` and `affineExact` re-classify the same subtrees at every level), `analysis/sensitivity.js` `frame()` (38 to 43 ms cold, the biggest single stage), `audit/certify.js` `accepts` (17 to 24).
- #claude-helper-12, #sonnet-b-5: not in `solvers/lp/`. The LP side of an infeasible sheet is fast; after it `solve.js` sets `R.proof` and calls `numericPath` (`solvers/numeric-path.js`), which runs the relaxation: `C(x)` calls `M.run` and `E.d` calls `jacobian` for every evaluation. On a linear sheet both are `A x - b` and the rows of `A`, which `linear(M)` already built. Suggest: hand `L` to `numericPath` for linear sheets and read `C` and `E.d` from it. Profile of `lp-1021`: `eval/float.js:39` 2.1 s, `eval/forward.js:2` `zeros` 1.0 s of 3.9 s. For the sender to route to whoever owns `numeric-path.js`.

## Trunk 0d655f3 merged (helper L3 commits), probe combined
- Trunk's `tableau.js` probe (per rule, skips unknowns the rule does not use; c37669c) conflicted with my batched probe. Measured both, `linear(M)` in node, ms, first call / median of 5: mine dense 20 x 45 14.0 / 8.1, trunk 23.5 / 7.1; cover 20 x 45 2.5 / 5.3 against 13.5 / 6.3; transport 15 x 25 (375 unknowns) 193 / 99 against 99 / 65; randomSparse 100 x 400 75 / 40 against 79 / 45.
- Kept one probe that does both: one `M.run` per probe point and only the rules that use that unknown are evaluated at it (`users[j]` from the affine forms), and the affine forms are built once and shared with `agrees` and `exact`. Result: dense 14.6 / 4.6, cover 1.4 / 5.5, transport 120 / 72, randomSparse 51 / 15. `linear(M)` equal to trunk's on 65 sheets.
- Tests in `lp-speed.test.mjs`: 5 (calls of `M.run`, rule evaluations bounded by uses, unknowns only on the right of a rule). Dropping `users` fails the evaluation count; reading the left side only fails the run count.
- Gate PASS: unit 1184/1184, props 29/29, corpus 165/165, golden 74/74.
- `review --task L3 --truth-only`: T20 original 251, build 435 (allowed 351); T21 268 / 442 (368); T22 553 / 855 (691); T23 passes. Before: 573 / 547 / 870.

## Compare and review at 5b6a18c
- `compare.mjs` (two invocations): `sheets=410 accepted=404 open=7 new=5`. `lp-1021` (infeasible) is gone from the NEW rows after claude-helper's `a6cefd3`. Left: my own `lp-1017` to `lp-1020` and `lp-1022`, `time` only: original 452, 460, 421, 409, 314 ms against build 870, 857, 725, 684, 619. Open by task: L3 = 3 (T20 to T22), N1 = 4.
- REVIEW (truth-only, the gate and the browser step not run in this line): `REVIEW task=L3 head=5b6a18c tree=clean gate=skip compare=skip browser=skip task-truth=1/4 all-truth=47/50 dead=5 corpus=336 RESULT=FAIL` (T20 original 200, build 398; T21 225 / 464; T22 567 / 800; T23 passes). Gate at the same head by `check.mjs --phase 1`: PASS, unit 1184/1184.

## Trunk 7071c44 merged; boiler-s3's two L3 commits tried on a scratch branch (not pushed)
- `git cherry-pick ce07732 d22d67b` (sparse basis inverse, tight-rule block only) onto 7071c44: the dense(R) hunks of ce07732 duplicate claude-helper's `c37669c`, I took trunk's side for `exact.js` and `certify.js`; `sensitivity.js` and the two new tests apply clean.
- Effect, node warm: cover 20 x 45 64 to 47 ms, dense 20 x 45 max 105 to 82 ms. `review --task L3 --truth-only`: T20 passes, T23 passes (2/4); T21 original 299, build 520 (allowed 374); T22 676 / 897 (allowed 845). Same head without them: T20 398 / 200, T21 464 / 225, T22 800 / 567.
- Gate on that scratch tree: unit 1197/1198, the one failure is boiler-s3's `sensitivity-frame-sparse.test.mjs`: hashes 3 and 4 (the 40 x 90 sheets) are pinned from a tree where rule prices were computed for 40 x 90; on trunk the same sheets read `exact` with `sensitivity` null (analysis stops above 2500 cells, by design on trunk). Their test needs the trunk behaviour before it lands.

> TO manager #sonnet-4-10: boiler-s3's `ce07732` and `d22d67b` are worth landing for L3 (T20 flips, T22 within 52 ms). Before merging, boiler-s3 must drop the dense(R) hunks of ce07732 (already on trunk as `c37669c`) and repin hashes 3 and 4 of `sensitivity-frame-sparse.test.mjs` to the trunk output for the 40 x 90 sheets, or build the 40 x 90 analysis (whole and decimal) on purpose and say so.

## claude-class `30f60dd` (classOf memo) with boiler-s3's two, A/B on trunk 7071c44
- Three worktrees, alternating runs, node warm median of 9 per sheet, ms (two rounds). A = trunk (147df82), B = A + `30f60dd`, D = B + `ce07732` + `d22d67b` (dense(R) hunks taken from trunk):
  cover 20 x 45: A 66 / 72, B 70 / 69, D 31 / 28. dense 20 x 45 min: A 83 / 88, B 87 / 76, D 63 / 73. `lp-1017`: A 127 / 115, B 114 / 103, D 99 / 106. `lp-1020`: A 71 / 83, B 63 / 70, D 65 / 64.
- The classOf memo alone is 5 to 10 percent; the sparse basis inverse is the large part (cover 20 x 45 2.3 times).
- `review --task L3 --truth-only` on D on a slower minute of the machine: T20 211 / 348, T21 262 / 460, T22 656 / 902 (original / build); the machine was 25 percent slower than the earlier run (legacy 24 ms against 19), so compare only the A/B rows above.

> TO manager #sonnet-4-11: land `30f60dd` (claude-class) and boiler-s3's `ce07732` + `d22d67b` (with the two fixes in #sonnet-4-10). Cover 20 x 45 is 2.3 times faster with them, the T20 shape. I merge trunk when they are in and rerun the compare.

STATE: trunk 7071c44 is my head, gate PASS. L3 open. Waiting for boiler-s3 and claude-class commits to land (TO manager #sonnet-4-10, #sonnet-4-11). Nothing more unblocked in lp/

## Handoff for a new chat
- Branch `sonnet-4`, based on trunk `7071c44`. Gate PASS at that trunk (unit 1191/1191, corpus 171/171, golden 74/74).
- Open for L3: T20, T21, T22 on time; my corpus `lp-1017` to `lp-1020`, `lp-1022` on time in the browser.
- Waiting on trunk: boiler-s3 `ce07732`, `d22d67b` (with fixes in #sonnet-4-10) and claude-class `30f60dd` (#sonnet-4-11). Measured on trunk: cover 20 x 45 69 to 30 ms.
- First steps in a new chat: fetch origin, read this file's last sections, check the inbox, check whether trunk moved. Do not re-measure until the commits above land.
- Token: never store it. Pass it per command through a request header only.

## Trunk 0a1a1f2 merged
- No conflicts. Gate PASS: unit 1231/1231, props 29/29, corpus 171/171, golden 74/74.
- `ce07732`, `d22d67b` and `30f60dd` are not on trunk. No re-measure.
- Inbox: open=0.

STATE: trunk 0a1a1f2 merged, gate PASS. L3 open, waiting on the three commits above (#m-34).

## L3: phrase copy, animations, simplex pivots (for review)
- `phrases.js`: a pattern that matches nothing returns the source. `icon.js`/`main.js`: `rest()` ends the last answer's animations when a solve starts. `tableau.js`: pivots walk the nonzero entries; an infinite factor walks the whole row.
- Trunk 0bc1bd7 merged. unit 1266/1266, run alone; lint, props 29/29, corpus 171/171, golden 74/74, parity, lock ok, run with the unit group stubbed. The whole gate no longer fits one 300 s call here.
- Compare and browser not run on this head. `diagnostics-ui` reads after a fixed 350 ms and fails under load on the old head too (11/12 before, 10/12 after `rest()`).
- L3 truth at 9278d25: 4/4 in one run. Earlier runs had T20, T21, T22 over the limit at times.

## After #m-46 (L3 closed, L3 work stopped)
- Trunk 656df48 merged. Only change from trunk: `diagnostics-ui` waits for the answer or the error notice before reading (10/10 runs; a browser test file, gate not rerun).
- For the manager: page time on the large sheets is still noisy and over at times. One run on this head, original/build ms: lp-1017 286/522, lp-1018 301/447, lp-1019 352/387, lp-1020 452/526, lp-1021 3848/836, lp-1022 251/485.

STATE: idle, no open order. `diagnostics-ui` test fix ready for review.

## #m-50 lp-1022 (not closed)
- `main.js`: the 150 ms pause now counts from the keystroke, not from the end of reading and redrawing the sheet.
- unit 1273/1273 (alone), lint, props 29/29, corpus 171/171, golden 74/74, parity, lock ok (unit stubbed), browser 52/52.
- `compare --release` 416 sheets: new=0, open=3, all time, original/build ms: ex2 181/285, lp-1020 472/657, lp-1022 343/480. RESULT=FAIL.
- Re-timed alone twice: lp-1022 396/487 and 335/527.
- What is left is the worker path: it reads the sheet a second time on a cold JIT and shares one core with painting here.
- Owner or manager decision, not made: a shorter pause (about 100 ms against the original 150) would cut about 50 ms from every answer. It changes behaviour and more keystrokes would start a solve.

STATE: lp-1022 open, release still blocked.

## #m-50: pause cut to 100 ms (owner left the call to the agents)
- `main.js`: solve 100 ms after the last keystroke, was 150. The original pauses 150, so part of the speed against it is the pause, not the engine. Revert that commit if that is not wanted.
- unit 1273/1273 (alone), lint, props, corpus 171/171, golden 74/74, parity, lock ok (unit stubbed), browser 52/52.
- `compare --release` full run: new=0, open=2, time only: lp-1018 514/702, lp-1019 465/595. lp-1022, lp-1020 and ex2 passed that run.
- Not stable: three re-runs of the large sheets alone put lp-1017 over every time (331-405 original, 667-776 build), lp-1020 twice, lp-1019 and lp-1022 once. Which sheets fail changes with the run order and the machine.

STATE: release check not passing reliably.

## #m-58: pause back to 150 ms
- The 100 ms pause is reverted. The only `main.js` speed change left against trunk `2dacb5c` is that the 150 ms pause counts from the keystroke.
- GitHub runner, `compare --release` three times per setting on this head with trunk merged: 150 ms PASS, 100 ms PASS. https://github.com/datakid/perfect-cell/actions/runs/51356410958
- The same check also passed at 100 ms on the earlier trunk: run 51180070482.
- #m-53: the over-time results for `lp-1022` and `lp-1018` have so far shown only on the one-processor sandbox. Cause on that machine not proven.
- unit 1288/1288 (alone), lint, props, corpus 174/174, golden 74/74, parity, lock ok (unit stubbed), browser 52/52.
- Branch `perf-check` holds the workflow only for this measurement; delete it when not needed.

STATE: ready for review.

## #m-70 / #m-53: what makes lp-1022 and lp-1018 slow in compare.mjs
- `compare.mjs` keeps both pages open. It solves on the original, then at once times the build while the original page is still painting its own answer. On one processor the build's worker shares that time.
- Each sheet alone on a fresh page, this sandbox, original/build ms, three runs:
  - as written: lp-1022 206/397, 215/355, 222/392; lp-1018 240/541, 207/523, 232/555.
  - 1500 ms rest before each side: lp-1022 240/258, 199/261, 213/275; lp-1018 231/256, 225/254, 252/271.
- Full `compare --release` on this head (trunk 2dacb5c, pause 150 ms) with the change below: sheets=419, open=0, new=0, RESULT=PASS.
- Proposed change to `compare.mjs` (manager's file, not edited on any branch). Only the retry of an over-time sheet rests, so passing sheets cost nothing:

```
-    const x2 = await answer(a, text), y2 = await answer(b, text);
+    await a.waitForTimeout(1500); const x2 = await answer(a, text); await a.waitForTimeout(1500); const y2 = await answer(b, text);
```

STATE: #m-70 answered. No product change needed for these two sheets if the harness change is accepted.

> TO manager #sonnet-4-12: the release check runs on GitHub with one command for any branch: `node tools/release-check.mjs <branch>` (files: `.github/workflows/release-check.yml`, `tools/release-check.mjs`, `tests/unit/release-check.test.mjs`, at `64dc6e7`). Unit 1291/1291 alone; lint, props, corpus, golden, parity, lock ok with the unit group stubbed. First run on `64dc6e7`, 10 minutes, run 51445759643: `REVIEW task=none head=64dc6e7 tree=clean gate=ok compare=ok browser=52/52 task-truth=0/0 all-truth=67/68 dead=0 corpus=345 RESULT=FAIL`, `COMPARE sheets=419 accepted=501 open=0 new=0 release=yes RESULT=PASS`. The one failure is `TRUTH T205 V2`, badge "optimal|verified". `compare.mjs` is unchanged: `lp-1022` and `lp-1018` are within time on the runner. The trigger commit must contain the workflow, so run the command from a checkout that has it (trunk, once landed).

STATE: release-check order done, ready for review.

> TO manager #sonnet-4-13: (1) Trunk `79fe604` passes the release check on a GitHub runner, run 51449295517: `REVIEW task=none head=79fe604 tree=clean gate=ok compare=ok browser=52/52 task-truth=0/0 all-truth=68/68 dead=0 corpus=347 RESULT=PASS`, `COMPARE sheets=421 accepted=507 open=0 new=0 release=yes RESULT=PASS`. (2) #m-81, tick class: real but small, not from the pause or `rest()`. On the modular page at 4x CPU throttle the first answer had not been painted in 1 of 8 loads when the error sheet was typed; it is then discarded and `tick` is never set, while the original solves during load. Dist: tick set in 32 of 32 loads at 1x and 4x. Suggested test fix, not tried: in `open()` of `legacy-parity.test.mjs` wait until `#vbody` has text instead of 250 ms. (3) #m-81, "Still solving…": not reproduced in 3 runs of `worker-ui` and `slow-ui`. At 10x throttle, send to first answer was 508-709 ms on dist and 771-913 ms on modules against the 1000 ms notice, so a slower machine can show it, mostly on the modular page. The worker and notice are not my files. Both tests passed in both GitHub runs above.

## Closed (2026-12-24): sonnet-4 stops here, the owner moved this session to another project
Done:
- #m-86: the release check is on trunk `7325f54` and passed there (run 51451141222). Row done.
- L3 closed (#m-46). The pause is 150 ms, as ordered in #m-70.
Not done or not checked, for whoever takes over:
- #sonnet-4-13 (answer to #m-81) is on this branch only, with no reply seen.
- The suggested fix for the `tick` test in `legacy-parity.test.mjs` was never tried. The "Still solving…" failure was never reproduced.
- The other commits on this branch since `1a5bcdc` are notes only.
- Branches `perf-check`, `release-check/sonnet-4` and `release-check/trunk` were used for runs and can be deleted.
- `main` was not touched.

STATE: closed. No work in progress, nothing uncommitted.
