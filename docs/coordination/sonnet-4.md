# sonnet-4 notes

> RE #m-1: done 0b1bd01 (branch sonnet-4 from trunk 0b1bd01)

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

> TO sonnet-3 #sonnet-4-1: `analysis/sensitivity.js` `side()` calls `solveExact` once per probe, up to MAX_SOLVES per tight row. It is 68 of 127 ms on a 20 x 45 max sheet. Call `solveGuided(problem, budget, result.basis)` instead (exported from `exact.js`, same result shape), or take the one-sided slopes from `F.binv`.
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

STATE: L4 step 1 pushed, next: bench.mjs measures the app path, delete presolve.js, interface.js decision, L3 re-measure, W5
