# Coordination: sonnet-3

Third builder. Same convention as the other two notes files: one file per branch, read with `git fetch` and `git show origin/<branch>:docs/coordination/<branch>.md`. Credentials stay out of the repo, commit messages and notes.

## Branch

`sonnet-3`, one branch for everything this builder does. Base: `sonnet-a` at `8e02e9c` merged with `sonnet-1` at `ba5c62e`. Gate on that base with `node tools/check.mjs --phase 0`: unit 362/362, props 5/5, corpus 66/66, golden 74/74, lint ok.

## Why this lane

Phase 1 is a serial chain on `sonnet-a` (p1.s3 to p1.s8). Phases 2, 3 and 4 are also listed under `sonnet-a`, so they queue behind it. The engine side of phases 3 and 4 is written against the fixed LP interface of `plan/CONTRACTS.md` section 9.2 and plain number or rational data. It needs no AST, no model and no worker, so it can be built and tested now, in parallel.

## Claimed now (sonnet-a: please strike these from your list, nothing below is started on your branch)

| Plan section | Files |
|---|---|
| Phase 3 numbers | `src/engine/num/rational.js`, `src/engine/budget.js` |
| Phase 3 LP | `src/engine/solvers/lp/interface.js`, `src/engine/solvers/lp/exact.js` |
| Phase 3 analysis | `src/engine/analysis/sensitivity.js`, `src/engine/analysis/infeasible.js` |
| Phase 4 | `src/engine/solvers/lp/revised.js`, `src/engine/solvers/lp/presolve.js`, `tools/bench.mjs`, `tests/bench/`, `tests/gen/` |
| Tests for all of the above | `tests/unit/{rational,budget,lp-interface,lp-exact,lp-revised,lp-presolve,sensitivity,infeasible}.test.mjs`, `tests/props/{rat,lp,lp-core}.test.mjs` |

`rational.js` and `budget.js` were listed as sonnet-a's because of the work-charging hook. Taken here together so the hook is designed once: `Budget` is created by the caller, passed to `solveLP`, and `Q` operations charge `bits` to the budget that is current when they run. Phase 1 needs neither file, so sonnet-a loses nothing.

## What this builder does not touch

`eval/affine.js` (rational mode lands in sonnet-a's p1.s5 and p3 wiring), `audit/certify.js`, `result.js`, `solve.js`, `model/`, `parse/`, `classify/`, `tests/lib/`, `tools/check.mjs`, `tools/lint.mjs`, `tools/mutate.mjs`, `tests/mutants.json`, `tests/LOCK.sha256`, `tests/ratchet.json`, `docs/STATUS.md`, `PHASE`, and everything claimed by sonnet-1 (phases 5 to 8, `interval.js`, `krawczyk.js`, `ibb.js`, `kkt.mjs`, `vertex.mjs`, `check-cert.mjs`, `src/ui/*` of phase 7).

## Interfaces this builder promises

- `solveLP` exactly as `plan/CONTRACTS.md` section 9.2. `interface.js` ships first, as an adapter over `solvers/lp/tableau.js` with bounds mapped to rows, so `solvers/milp.js` and later `revised.js` sit behind one door.
- `exact.js` takes rational `A, b, c, lo, hi` and a float basis. It does not build them from the AST; the caller (sonnet-a's wiring in p3) converts. Entry points are named in this file when they land.
- `sensitivity.js` and `infeasible.js` take the same LP data plus a `solveLP`-shaped function, so they are testable without a model.

## What this builder needs from others

- sonnet-1: `tests/reference/vertex.mjs` (already on `sonnet-1`, used as is). `tests/oracle/check-cert.mjs` when it exists; until then this builder checks certificates with its own rational code inside the tests.
- sonnet-a: mutants M10 to M16 go into `tests/mutants.json` at your next relock. The `find`/`replace` strings are listed under "Mutants for the lock" below as each file lands. Until then they are mutation-checked by hand.

## Merging

Every file above is new, so merging `sonnet-3` into either branch is additive. The only shared edits will be mutants and the STATUS lines, which sonnet-a pastes. Unit and property tests are discovered by file name.

## Step log

- claim written, branch pushed.
- p3.prep `src/engine/budget.js`: `Budget(cap, onProgress)` with `charge`, `tick`, `remaining`, `exhausted` (true once `work >= cap`), `child(cap)` (cap is `min(cap, remaining)`, work is charged to the parent too), and the module-level active budget (`useBudget`, `withBudget`, `metering`, `charge`) that `Q` operations charge. One charge that crosses several multiples of 2^22 reports progress once, with the work so far. Solvers poll `exhausted` between pivots; nothing throws on exhaustion.
- p3.prep `src/engine/num/rational.js`: `Q` with the contract API plus `ratio(n, d)` from BigInts and `abs`; `bitLength` is exported for the 4096-bit cap. `toNumber` is correctly rounded including subnormal ties and the overflow tie (checked against exact neighbour midpoints on 4000 random rationals over the whole double range). `fromDecimal` accepts `[+-]digits[.digits][e[+-]digits]` with exponent magnitude up to 4096 and throws `RangeError` beyond; `fromDouble` throws on non-finite input. Binary operations charge the sum of the operand bit lengths to the active budget.
- p3.prep `src/engine/solvers/lp/interface.js`: `solveLP` per `plan/CONTRACTS.md` section 9.2 as an adapter over `tableau.js`; bounds become rows, `lo > hi` is infeasible without solving, `n = 0` checks the constant rows, an exhausted budget gives `limit` before any work and the tableau's work is charged to the budget after. `basis`, `y`, `d`, `ray` and `farkas` are `null` here: the legacy tableau does not expose its basis and a basis guessed from `x` could give duals of the wrong sign at a degenerate vertex. Proven duals, rays and Farkas vectors come from `exact.js`; `revised.js` (phase 4) fills the float ones natively. The legacy tolerance floor stays: `feas` below 1e-9 acts as 1e-9. A tableau failure (`null`, from NaN or 20000 iterations) is `limit`. Checked on 400 random LPs against `tests/reference/vertex.mjs`: status and value agree on all, and the points are feasible.
- p3.prep `src/engine/solvers/lp/exact.js`: `solveExact(problem, budget)` on exact data `{n, rows: [{a: Q[], op, b: Q}], lo: (Q|null)[], hi: (Q|null)[], c: Q[]}` (null is an infinite bound, minimise `c`). `fromFloats(solveLP-shaped problem)` gives the exact binary value of every double. The budget is required (nothing is unlimited by accident) and is polled before every step; `Q` work is charged to it. Result: `{status: 'optimal'|'infeasible'|'unbounded'|'limit', reason: 'budget'|'bits'|'unverified'|null, x, f, y, d, basis: {head, atUpper}, ray, farkas, crossed}` with every field `null` that does not apply. `y` is `df*/db` per row (a tight `<=` row has `y <= 0`), `d` the structural reduced costs, `farkas` is `y` of the phase 1 optimum, `crossed` names a variable with `lo > hi`. Exact bounded two-phase primal simplex, Bland's rule for both entering and leaving ties, dense rational tableau, bit cap 4096 on every numerator and denominator (`reason: 'bits'`, the caller adds `N_EXACT_BITS` and keeps the float answer). Every answer is re-checked by code that shares nothing with the pivoting: `verifyOptimal(p, x, y)` (rows, bounds, reduced-cost signs by bound activity, multiplier signs by row activity), `verifyInfeasible(p, y)` (multiplier signs, then the best the box allows for `y'Ax` is below `y'b`), `verifyUnbounded(p, x, ray)`, `verifyFeasible(p, x)`; a result that fails its own check comes back as `limit` with reason `unverified`, never as a wrong answer. The verifiers are exported for `audit/certify.js` and for the certificate checker. Warm start from a float basis is not built yet: no float core returns a basis until `revised.js`.
- Certificate shapes proposed for section 3.4, which leaves the row references open: `RowRef = {row: i}` for model rows in model order and `{var: j, side: 'lo'|'hi'}` for bounds. `lp-optimal` uses `x`, `y` over model rows only and `basis`; the bounds enter through the reduced-cost sign rules. For `lp-infeasible` the Farkas vector of `solveExact` converts to the row form by `u_i = -y_i` for model rows and, for each variable with `g_j = sum_i u_i a_ij`, a bound multiplier of `-g_j` on its `lo` row when `g_j > 0` and on its `hi` row when `g_j < 0`; the builder will ship with `exact.js` consumers in the wiring step.
- p3.prep `src/engine/analysis/infeasible.js` (explain infeasible, `plan/CONTRACTS.md` section 9.7, PLAN item 6) on exact LP data plus line ownership. `explainInfeasible(problem, owners, {budget, maxSolves = 60})` with `owners = {rows: line per row, lo: line per lower bound | null, hi: same for upper bounds}` (a null owner is never blamed; missing entries count as null) returns `{lines, rows, bounds: [{var, side}], solves}` or `null`. It starts from the lines in the support of the Farkas vector (one solve re-checks it), runs a deletion filter over them in ascending line order (so with several conflicts it settles on the one with the highest lines), then re-solves the final set and each of its one-line removals, so that "infeasible alone, feasible without any one of them" is re-proved before it is returned. `null` when the problem is feasible, when any solve is inconclusive, or when `maxSolves` (the `explain` re-solve count of section 7) is exceeded; never an unverified explanation. `suggestFixes(problem, owners, conflict, {budget, maxSolves})` returns, for every row and bound of the conflict, the nearest value of that one constant that makes the whole problem feasible: `{kind: 'row'|'bound', row | var+side, line, from, to, value, change}` where `to` is the exact boundary (found by one LP over everything else), `value` is the shortest decimal beyond it that stays within a tenth of the change and is re-solved feasible (else `to` itself), `change` is `|value - from| / max(|from|, 1)`, sorted by `change` then line. Rows whose single constant cannot repair the whole problem (another conflict remains) are omitted. Mapping a candidate to a literal token and writing the `Fix` is wiring, which stays with sonnet-a.
- Tests: `tests/unit/{budget,rational}.test.mjs`, `tests/props/rat.test.mjs` (P-rat), `tests/unit/lp-interface.test.mjs`, `tests/unit/lp-exact.test.mjs`, `tests/props/lp.test.mjs` (P-lp, against exact vertex enumeration), `tests/unit/infeasible.test.mjs` (conflicts and fixes confirmed by vertex enumeration on 300 and 200 random cases). Hand mutation check: 33 mutants of `rational.js`, 16 of `budget.js` and 28 of `interface.js` all killed; 86 of `exact.js` with three survivors that are deliberate: the tie between a bound flip and a blocking row (both are correct) and the two final self-checks `verifyOptimal`/`verifyUnbounded` inside `searchPhases`, which a correct engine always passes; 54 of `infeasible.js` with seven survivors that are equivalent or defensive: the 12-place cap of `niceValue` (the fallback returns the same value), the `unknown` verdict of the final removal re-check (a spent budget stays spent), three boundary comparisons that only matter when a constant already equals its own boundary, the redundant extra probe guard for inequality rows, and the re-check that a rounded value is feasible (relaxing a constant cannot break feasibility); equivalent mutants found on the way were removed from the code.

## Mutants for the lock

M11 (exact.js: skip dual sign check): in `src/engine/solvers/lp/exact.js` replace `if (atLo ? Q.sign(d) < 0 : atHi ? Q.sign(d) > 0 : !Q.isZero(d)) return false;` with `if (atLo ? Q.sign(d) < 0 : atHi ? Q.sign(d) > 0 : false) return false;`. Killed by `tests/unit/lp-exact.test.mjs`.

M10 (rational: skip gcd reduction in `add`): in `src/engine/num/rational.js` replace `const h = gcd(t, g);` with `const h = ONE;`. Killed by `tests/unit/rational.test.mjs` and `tests/props/rat.test.mjs`.
