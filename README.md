# Perfect Cell

Sandbox copy of `astra` at `51cc3b076fc307c4894c77a997dce166fae6b08c`. Engine work originally based on the default branch of [datakid/perfect-cell](https://github.com/datakid/perfect-cell) at `8d7224e74437c747b66076804d7ec9d7b136f26d`. This is a working-tree copy, not a clone with history. No external site was deployed. The original planning documents and `draft/HANDOFF.md` are historical context; the manager branch and external phase contracts were not imported.

## Entry points

- `index.html` is the offline editor. Open from disk or serve over HTTP. It keeps `pc.sheet`, `pc.prev`, `pc.theme` and `pc.skin` in the same origin's localStorage. No data migration. `PerfectCell.build(text)` and `PerfectCell.solve(model)` remain synchronous numeric APIs. The editor submits numeric solves to a disposable worker, cancels stale jobs on edit and falls back to direct evaluation when worker startup fails. Symbolic affine metadata replaces point probes, both integer paths recheck rounded copies, and floating simplex no longer reports exact proofs. Strict rules in this editor are still relaxed and flagged. `?legacytest` enables legacy console probes, whose original trust expectations predate the changes.
- `draft/try.html` runs the modular solver via an ES module worker over HTTP. It does not persist sheets. `draft/try.html?selftest` runs the generated corpus. The modular API is also available over HTTP from the editor as `await PerfectCell.solveSheet(text, options)`. This API is not the editor's automatic solver.
- Node 20+ or browser modules: copy `draft/` intact. `draft/index.mjs` exports the engine modules, `draft/solve-sheet.mjs` is the direct entry, and `draft/solve-worker.mjs` is the browser worker. No package installation or build is needed.

```js
import { solveSheet } from './draft/solve-sheet.mjs';
const result = solveSheet('0 <= x <= 5\nmaximize 2x', {
  workLimit: 1000000, nodeLimit: 128, maxBits: 2048,
  explain: true, sensitivity: true
});
```

## Modular engine contract

- `sheet.mjs` and `expression.mjs` parse source lines into ASTs. Diagnostics include zero-based lines, columns, messages and suggestions. `sum(1..12)`, `avg([1,2,3])`, mixed expression aggregates, descending integer ranges and finite numeric sets such as `x in {1,2,5}` lower into existing arithmetic or linear constraints. Set selectors are internal. Integer declarations on definitions become equality constraints. Custom tolerance on affine sheets changes the numeric audit, not the exact feasible set.
- `two-phase.mjs` solves standard-form maximization using exact sparse tableau updates and Bland ordering. It checks primal/dual, Farkas or improving-ray witnesses with `exact.checkStandardLP` before returning. The public matrix is still dense. `solveSheet` serializes closed continuous LP witnesses as rational strings in `certificate`; the low-level `solveStandard` uses BigInt rational objects. A normalized certificate is not a proof that the source was translated correctly. `audit.mjs` separately evaluates points against the parsed source. An audit failure is inconclusive.
- `strict.mjs` tightens strict integer lattice rows exactly. Continuous strict feasibility and optimum attainment use a positive common margin, the closure and a second margin solve on the optimal face. `supremum` and `infimum` return `goal` without a spurious optimizer. Strict rows with continuous terms in mixed integer models are unsupported.
- `integer.mjs` searches best relaxation first, coalesces branch bounds and branches on a most fractional coordinate. `bound` includes the objective offset and original direction, `gap` is absolute, and `inconclusive` can carry an incumbent. An unbounded integer relaxation is not a proof about the integer problem. `integer-candidate` is not a replayable whole-tree certificate.
- Closed continuous optima can include `rows` with exact slack, price and allowable RHS delta interval for the current nondegenerate basis. Null endpoints mean unbounded perturbation; null `delta` means unavailable. Prices refer to a unit increase of the normalized RHS, not arbitrary source edits. Infeasible LPs can return `conflict.lines` grouped by source line. `irreducible` means deletion-minimal within the fixed model, not minimum cardinality or a verified text repair.
- `solve-quadratic.mjs` handles small convex quadratic goals. `solve-roots.mjs` isolates square systems in finite boxes. `global.mjs` handles bounded arithmetic objectives on boxes of up to six continuous variables with exactly representable supported bounds. `global-bound` separates the floating sample `goal`, outward-rounded `goalInterval`, rigorous `bound` and absolute `gap`. Check `withinTolerance` before drawing conclusions. Unresolved root boxes and overlapping enclosures are not distinct-root proofs.
- Worker client: `client.solve(text, {options, progress})` returns a promise for `{value, fallbackReason}`. `client.cancel()` terminates the active worker. `progress` signals a delayed solve, not a completion percentage. The direct API and startup fallback run synchronously.

## Astra review pass

Use `draft/try.html` or `solveSheet`, not the legacy automatic editor. `budget N` caps the supplied work limit; it cannot raise the caller ceiling. Nonlinear paths still use solver-specific accounting. Closed continuous LP conflicts are rechecked as groups. For irreducible conflicts the solver tries relaxing trailing numeric `<=` or `>=` limits, ranking successful edits by absolute change divided by absolute original value (denominator one for zero). `fix` is optional and requires an optimal audited replay of the full edited sheet. The demo applies it only on request. The search is budget-limited and does not guarantee the cheapest possible edit.

Prices require an exact normalized RHS perturbation solve. Missing prices can reflect degeneracy or insufficient remaining work. Named input ranges and source-unit mapping remain open. Reviewers: check chained constraints and independent contradictions, min/max price signs and work exhaustion, then browser cancellation and applying a fix. No upstream merge or deployment.

## Verification and remaining work

Run `node --test tests/engine.test.mjs tests/analysis.test.mjs` from this directory. This includes `tests/corpus.mjs` (300 parameterized LP, integer, quadratic and root sheets), 250 seeded dense/sparse comparisons with witness checks, plus strict inequalities, conflict grouping, global bounds, aggregates, choices, limits, cycling and offline regression tests. `tests/oracle/original.html` is the untouched upstream editor; `draft/dense-reference.mjs` preserves its upstream modular LP counterpart. The tests have been authored but not executed in this workspace. No performance or release gate is claimed.

Next: run the suite, compare browser and Node results, verify worker cancellation and file fallback, and benchmark normalization, pivoting and certificate checking separately. The 500-variable / 2,000-rule input guard is not a speed guarantee. Remaining work includes full parity between editor and modular grammar, AD in the numeric optimizers, source-level proof mapping, exact MILP tree replay, sparse revised LU and presolve, general nonlinear constraints and transcendental enclosures, general repairs, unit inference, conditionals, dates and table imports. The original installability, full accessibility and sheet-history gates are still open. Do not use the historical service-worker asset list as a deployment manifest.
