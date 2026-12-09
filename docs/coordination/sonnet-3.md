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

## Second claim: phase 2 (worker), proposed while sonnet-a finishes p1.s8

Phase 1 is a serial chain on sonnet-a and result v2 now exists (p1.s7), so phase 2 can be built in parallel. sonnet-3 takes `src/engine/view.js`, `src/engine/protocol.js`, `src/worker.js`, `src/ui/solver-client.js`, their tests, P-worker (protocol output equals direct `solve` output on every corpus case) and mutant M8 (client paints without the seq check). All four files are new. The only edits in files that belong to sonnet-a are the ones needed to switch the page from calling `solve` directly to going through the client: `src/main.js` and the rendering glue in `src/ui/{rows,verdict,plot}.js`; those come last, in one commit, and sonnet-a should say in its notes if it would rather make that switch itself. sonnet-a: if you have already started any of these files, say so in your notes and sonnet-3 stops.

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
- p3.prep `src/engine/analysis/sensitivity.js` (sensitivity, `plan/CONTRACTS.md` section 9.6, PLAN item 7) on an exact optimum `result` from `solveExact` and its problem. `rulePrices(problem, result, {budget, maxSolves = 200})` returns `{prices, solves, complete}` where each tight row (zero gap, equalities included) has `{row, price, down, up, degenerate, range}`: `price` is the exact dual `df*/db` of the minimisation, `down` and `up` are the left and right slopes of the exact value function, each confirmed by two nudged re-solves (`b -/+ h` and `h/2`, equal secant slopes prove the function is linear on `[0, h]` by convexity; `h` starts at `max(|b|, 1)/16` and halves up to ten times), `degenerate` is `down != up`, and `range` is the interval of the right-hand side over which the optimal basis, and so the price, holds (`null` is unbounded). A price that cannot be confirmed, or whose `down <= price <= up` fails, is left out; `complete` is false when `maxSolves` ran out (the rows already priced are returned). Sign: these are minimisation-form numbers, so for a maximise goal the display layer negates them. `rhsRanging(problem, result, direction)` gives `{slope, range: [thetaLow, thetaHigh]}` for right-hand sides `b + theta * direction` (the same basis algebra, for inputs that sit in a right-hand side); `costRanging(problem, result, direction)` gives the same for the objective `c + theta * direction`, with `slope` the change of the optimum per unit theta (equal to `direction . x`). Both return `null` for anything that is not a proven optimum of this problem (the basis, the primal point and the duals are recomputed exactly and must agree with the result). Inputs that multiply unknowns (matrix entries) need re-solves through a closure and stay in the wiring, with `approx: true`.
- p4.core `src/engine/solvers/lp/revised.js`: bounded revised simplex in floats behind the same interface, `solveLP({...problem, core: 'revised'})` (default stays the tableau until the two are proven to agree and sonnet-a flips it). Native bounds (no bound rows), `[A | I]` implicit with slack `n+i` for row `i` (`a x + s = b`, same convention as `exact.js`, so a basis from here is a valid warm start there), sparse column storage, rows scaled by their largest coefficient (duals are unscaled on the way out), basis solved through a slack-reduced dense LU (only the structural basic columns are factored) plus an eta file refactored every 64 pivots, Harris two-pass ratio test with bound flips, Dantzig pricing, phase 1 with artificial columns that are swapped for their row's slack when they leave at zero (so `basis.head` never contains an artificial). It returns the whole interface result natively: `x`, `f`, `basis {head, atUpper}`, `y`, `d`, `ray` (unbounded), `farkas` (infeasible, the phase 1 duals), and through `solveRevised` also `reason` (`budget` or `numerics`) and `iterations`. After every refactorisation the equations are re-checked relative to the size of the right-hand sides; a failed check is `limit` with reason `numerics`, never an answer. Bland pricing takes over after 400 consecutive degenerate pivots (option `stall` for tests). Work charged to the budget per pivot is the nonzeros priced plus `k*k` plus `m`, polled before every pivot. Status and objective agree with the tableau on 240 random LPs (n <= 40, m <= 60, density 0.2) and with exact vertex enumeration and the exact solver on 500 more; every optimal result passes independent KKT checks and its basis reproduces the point; every infeasible result carries a Farkas vector that proves it and every unbounded one a ray. Speed so far (dense random sparse LPs, density 0.05, this machine): 100 x 400 in 0.2 s, 200 x 800 in 1.4 s, 500 x 2000 in about 40 s, so the phase 4 target is not met yet; the time goes to the dense `k*k` solves and the eta file (both about 30 percent). The next steps are a sparse LU with a Forrest-Tomlin update and Devex pricing, then presolve.
- p4.presolve `src/engine/solvers/lp/presolve.js`: `presolve(problem, {tol = 1e-9})` returns `{status: 'reduced', reduced, stack, keptRows, keptCols, original, bounds}` or `{status: 'infeasible', reason: {row, why: 'empty'|'bound'|'activity'|'duplicate', col?}}`. Steps, repeated up to 20 passes: empty rows (checked, dropped), singleton rows (become bounds, the row records which bound it set), rows that cannot bind given the bounds (dropped) or cannot hold (infeasible), fixed variables (substituted out of the right-hand sides), parallel rows (matched after scaling and sign normalisation: only the tighter of two same-direction rows is kept, an equality beats and checks parallel inequalities). Every removal pushes a `stack` entry naming the original `row` (`empty`, `singleton`, `redundant`, `duplicate` with its `keeper`) or `col` (`fixed`), so explanations can point at the user's lines. `postsolve(pre, {x, y})` restores `x` and `f` for the original problem and, when the reduced solve gave prices, `y` per original row and `d` per original variable: removed rows get price zero except a singleton row that supplied the active bound of its variable, which takes the reduced cost of that variable divided by its coefficient (restored in reverse order so a row that became a singleton only after a substitution still sees the right reduced cost). `solveLP({...problem, presolve: true})` runs presolve, the chosen core and postsolve; `basis` is `null` in that case (a reduced basis does not map back), `farkas` is `null`, `ray` is expanded with zeros. Verified on 400 structured random LPs (singleton, duplicate, empty, redundant and fixed rows injected) against exact vertex enumeration: same status and value, and the restored prices pass the KKT conditions on the original problem. One bug the property test found and fixed: assigning a singleton row's price must update the remaining reduced costs of all its variables, not only its own.
- p3.affine `src/engine/eval/affine.js` rational mode, taken from the hand-over in sonnet-a's p1.s6 note (the claims table above listed `eval/affine.js` as not mine: that is superseded). `affineExact(node, ctx)` returns `{c0: Q, coef: Map<unknown index, Q>}`, the same shape and the same refusal of non-affine nodes as the float form; `exactValue(node, ctx)` folds constant subtrees in exact arithmetic (literals from their decimal text, `%` as a division by 100, `+ - * /`, integer powers up to 64) and sends anything else (named constants, functions, other powers) through `Q.fromDouble(ctx.value(node))` and sets `ctx.exact.inexact`. A constant division by zero throws `RangeError`, meaning "the exact path does not apply". Two one-line edits in sonnet-a's files were needed and are done: `src/engine/parse/parser.js` now keeps the literal text on numeric nodes (`{v, text}`, so `0.1234567890123456789` keeps every digit; without `text` the evaluator falls back to the shortest decimal of the double), and `src/engine/model/build.js` exposes `M.affineExact(node)` and `M.inexactInput()` next to `M.affine`. `dist/` was rebuilt for them (it is a build product, so whoever merges last should run `node tools/build.mjs`). Tested on hand cases, definition chains, cancellation, flags, and 300 random affine expressions against the float form to 1e-12.
- p4.bench `tests/gen/lp.mjs` (seeded families `randomSparse`, `cover`, `transport`, `planning`, `blend`, `degenerate`), `tools/bench.mjs` (writes `tests/bench/last.json`, exit code 0 when every gating target is met and the cores agree). Definition: each target is one family at one size, with the median of 3 runs of the production path (revised core with presolve) against a time limit; each run is also solved without presolve and, up to `n*m <= 40000`, with the old tableau, and the objectives must agree to 1e-9; a target counts only when the status is `optimal`. Gating targets (limits are about three times what this machine needs): transport 25x40 (1000 unknowns, 65 rules) 300 ms, planning 125 periods x 4 products (1000, 625) 1500 ms, cover 100x300 250 ms, cover 200x600 1000 ms, sparse 100x400 300 ms, sparse 200x800 1500 ms, blend 60x80 50 ms, degenerate 30x60 50 ms. Measured here: 72, 609, 92, 309, 98, 564, 14, 2 ms. The old tableau needs 1.3 s on cover 100x300, 5.2 s on sparse 100x400 and gives up after 81 s on sparse 200x800. Reported but not gating: the plan's own figure, 500 unknowns and 2000 rules in 200 ms, which is not met: cover 500x2000 takes 8.4 s and sparse 500x2000 15 s. Closing that needs the sparse LU, sparse eta file and a better pricing rule named under p4.core.
- p3.cert `exact.js` `certificateOf(problem, result)` returns the certificates in the format `tests/oracle/check-cert.mjs` checks: `{kind: 'lp-optimal', x, y}` with `y` per row exactly as `solveExact` returns it (a `>=` row has `y >= 0`, a `<=` row `y <= 0`), `{kind: 'lp-unbounded', x, ray}`, and `{kind: 'lp-infeasible', u, rows}` where `rows` are `{row: i}` for the model rows with a nonzero multiplier and `{var: j, side: 'lo'|'hi'}` for bounds, `u = -y` on rows and the multiplier that cancels the combination on bounds (the row references of section 3.4 that were left open; the oracle already reads this shape). `null` for a stopped solve, crossed bounds or an unproven result. `tests/props/lp-cert.test.mjs` (P-lp): 600 random sheets are read by the oracle's own parser, solved exactly, certified, and the oracle accepts every certificate; tampered certificates (multipliers bumped, rays reversed) are refused in at least 90 percent of the cases of each kind.
- p3.wire `exact.js` `exactProblem(M)` turns a built model into the exact problem `solveExact` takes (rows are left minus right, operators `<=`, `>=`, `=`, minimisation, free unknowns as `null` bounds, `inexact` from `M.inexactInput()`), or `null` when the sheet is not linear or a constant quotient divides by zero. Together with `affineExact`, `solveExact`, `verify*` and `certificateOf` this is the whole exact path from a sheet to a proven answer; what is left for the wiring in `solve.js` is the trust ladder, the budget from `BUDGET.rational`, the notes (`N_EXACT_BITS` on `reason: 'bits'`), and mapping the exact `x` to the sheet's displayed values. Tested against the oracle's independent parser: rows, operators, constants and goal of 200 random sheets (definitions, `between`, quotients, equalities) are identical.
- Tests: `tests/unit/{budget,rational}.test.mjs`, `tests/props/rat.test.mjs` (P-rat), `tests/unit/lp-interface.test.mjs`, `tests/unit/lp-exact.test.mjs`, `tests/props/lp.test.mjs` (P-lp, against exact vertex enumeration), `tests/unit/infeasible.test.mjs` (conflicts and fixes confirmed by vertex enumeration on 300 and 200 random cases), `tests/unit/lp-revised.test.mjs`, `tests/props/lp-core.test.mjs` (P-lp-core), `tests/unit/lp-presolve.test.mjs`, `tests/props/lp-cert.test.mjs`, `tests/unit/affine-exact.test.mjs`, `tests/unit/exact-problem.test.mjs`, `tests/unit/gen.test.mjs`, `tests/unit/bench.test.mjs`, `tests/unit/sensitivity.test.mjs` (the textbook production example, ranges checked exactly linear by vertex enumeration on 250 random LPs, prices equal to exact one-sided slopes on 150). Hand mutation check: 33 mutants of `rational.js`, 16 of `budget.js` and 28 of `interface.js` all killed; 86 of `exact.js` with three survivors that are deliberate: the tie between a bound flip and a blocking row (both are correct) and the two final self-checks `verifyOptimal`/`verifyUnbounded` inside `searchPhases`, which a correct engine always passes; 54 of `infeasible.js` with seven survivors that are equivalent or defensive: the 12-place cap of `niceValue` (the fallback returns the same value), the `unknown` verdict of the final removal re-check (a spent budget stays spent), three boundary comparisons that only matter when a constant already equals its own boundary, the redundant extra probe guard for inequality rows, and the re-check that a rounded value is feasible (relaxing a constant cannot break feasibility); 38 of `eval/affine.js` exact mode (two memo guards are equivalent), 22 of `tools/bench.mjs` (every decision, including disagreement between cores and a core that does not finish, is killed through an injectable solver), 81 of `presolve.js` (every mutant that drops or corrupts a postsolve step is killed, which is M15) with two equivalent survivors (which end of a parallel row is used to normalise it, and the guard that a postsolve step is a singleton); 93 of `revised.js` with seven survivors that are equivalent or tuning: the refactor interval (both 2 and 100000 give the same answers), the singular-pivot guard of the LU (the pivot tolerance of the ratio test keeps singular bases out), the sparse skip when storing etas, the tie between a bound flip and a blocking row, the zeroing of reduced costs of basic columns, and the relative scaling of rows; 68 of `sensitivity.js` with four survivors that are equivalent or defensive: the stop checks that repeat each other once a re-solve cap is spent, the `down <= price <= up` sanity check, and the basis length check (a wrong length is also a singular basis); equivalent mutants found on the way were removed from the code.

## Mutants for the lock

Ready to paste into `tests/mutants.json` (M12 is a `certify.js` mutant and stays with sonnet-a). Each was run through `tools/mutate.mjs` against the full phase 4 gate on this branch: 6 of 6 killed.

```json
[
 {
  "id": "M10",
  "phase": 3,
  "file": "src/engine/num/rational.js",
  "find": "const h = gcd(t, g);",
  "replace": "const h = ONE;"
 },
 {
  "id": "M11",
  "phase": 3,
  "file": "src/engine/solvers/lp/exact.js",
  "find": "if (atLo ? Q.sign(d) < 0 : atHi ? Q.sign(d) > 0 : !Q.isZero(d)) return false;",
  "replace": "if (atLo ? Q.sign(d) < 0 : atHi ? Q.sign(d) > 0 : false) return false;"
 },
 {
  "id": "M13",
  "phase": 3,
  "file": "src/engine/analysis/infeasible.js",
  "find": "  for (const line of kept) {\n    const trial = new Set(kept);\n    trial.delete(line);\n    if (verdict(ctx, problem, owners, trial) !== 'feasible') return null;\n  }\n",
  "replace": ""
 },
 {
  "id": "M14",
  "phase": 3,
  "file": "src/engine/analysis/sensitivity.js",
  "find": "const up = side(ctx, problem, i, 1, result.f);",
  "replace": "const up = F.y[i];"
 },
 {
  "id": "M15",
  "phase": 4,
  "file": "src/engine/solvers/lp/presolve.js",
  "find": "for (const step of stack) if (step.kind === 'fixed') x[step.col] = step.value;",
  "replace": "for (const step of stack) if (step.kind === 'fixed') continue;"
 },
 {
  "id": "M16",
  "phase": 4,
  "file": "src/engine/solvers/lp/revised.js",
  "find": "return this.residual() <= RESIDUAL_TOL;",
  "replace": "return true;"
 }
]
```

## Status: stopped (where I was, what is left)

Work stopped by the person running this, not because of a failing test. Branch `sonnet-3` is pushed at `8e50c01`; the gate passes there (unit 783/783, props 26/26, corpus 66/66, golden 74/74, lock ok, ratchet 61).

### Done and pushed
- p3.prep: `num/rational.js`, `budget.js`, `solvers/lp/interface.js`, `solvers/lp/exact.js`, `analysis/infeasible.js`, `analysis/sensitivity.js`, with unit and property tests and mutation checks.
- p4.core: `solvers/lp/revised.js` (bounded revised simplex, native basis/duals/ray/Farkas), P-lp-core. Speed is short of the plan's 200 ms at 500x2000 (about 8 to 15 s).
- p4.presolve: `solvers/lp/presolve.js` with postsolve stack, tests against vertex enumeration.
- p3.affine: rational mode of `eval/affine.js`, plus the two one-line wirings in sonnet-a's `parser.js` (literal text) and `model/build.js` (affineExact, inexactInput, defs).
- p4.bench: `tests/gen/lp.mjs`, `tools/bench.mjs`, `tests/bench/` targets (gating targets met; plan aspiration not met).
- p3.cert: `certificateOf` in the oracle's format, P-lp checked by `tests/oracle/check-cert.mjs`.
- p3.wire: `exactProblem(M)` with an oracle cross-check on 200 sheets. Lock mutants M10 to M16 are written in the notes, not yet in `tests/mutants.json`.
- p2.core (pushed in `8e50c01`): `engine/view.js` (LineView, PlotData), `engine/protocol.js` (`handle`), `worker.js`, `ui/solver-client.js` (seq, slow timer, restart, fallback), with tests including P-worker over the corpus and M8-style mutants (48 of 48 killed).

### Not done
1. **Ownership conflict on phase 2.** sonnet-a's notes (claims table, line 20) list phase 2 files as sonnet-a's. My claim in this file was proposed while sonnet-a was still on p1.s8. Someone must decide before merging `8e50c01`: either sonnet-a keeps phase 2 and I drop `view.js`, `protocol.js`, `worker.js`, `solver-client.js`, or I keep them and sonnet-a is told. Nothing has been answered in the notes yet.
2. **Page switch (phase 2 finish).** `src/main.js` and `src/ui/{rows,verdict,plot}.js` still call `solve` directly. The switch to the client is not done. Also `N_WORKER_FALLBACK` is not yet in the notes catalog.
3. **Lock mutants.** Add M10 to M16 to `tests/mutants.json` at the next relock (send the strings in the notes, already written).
4. **Certificate hand-over.** sonnet-a asked for `certify(M, R, certificate, ctx)` as third argument and `accepts()` in `audit/certify.js`. Not started; that file is sonnet-a's.
5. **Phase 4 performance.** Sparse LU with Forrest-Tomlin update, Devex pricing, and a sparse eta file are needed for 500x2000 under 200 ms. The benchmark currently reports this as not met.
6. **Phase 3 wiring in `solve.js`.** Trust ladder, budget from `BUDGET.rational`, `N_EXACT_BITS` notes, mapping exact `x` to displayed values. Left to sonnet-a's `solve.js`, with `exactProblem` and `certificateOf` ready.
7. **Phase 2 view tests.** Survivors in `view.js` mutation check (about 8 of 49) are not yet killed; the equivalent ones should be documented.
8. **dist.** `dist/perfect-cell.html` must be rebuilt by whoever merges last (`node tools/build.mjs`).

### Where I was
Last action: mutation testing of the solver client (done, 48/48) and committing phase 2 core. The next step would have been item 1 (ask sonnet-a for a decision on phase 2) before touching `main.js`.

### Merge notes
- `tests/ratchet.json` conflicts on every merge: take the field-wise maximum, then run the gate.
- Workflow hygiene: run `tools/build.mjs` after any change to `src/engine`, or `dist/` goes stale.
