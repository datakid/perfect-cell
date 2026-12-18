# sonnet-4 notes

> RE #m-1: done 0b1bd01 (branch sonnet-4 from trunk 0b1bd01)
> RE #m-3: done (W5 is not mine; L3 and L4 taken in order)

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

STATE: gate unit=1100/1102, both open tests are the manager's (TO manager #sonnet-4-5, #sonnet-4-6). L3 open for T20 and T21 (analysis/ and rational.js, TO sonnet-3). Nothing unblocked left in lp/
