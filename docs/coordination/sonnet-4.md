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

STATE: L3 step 1 pushed, next: tools/bench.mjs measures the app path (L4), then L3 re-measure
