# Sonnet handoff

Port useful pieces from this directory into the current repository step by step. This is an **untested, unintegrated draft**, not a release branch. The snapshot supplied here had `index.html`, `CLAUDE.md` and `PLAN.md`, but not `docs/STATUS.md`, `plan/BUILD-PLAN.md`, `plan/CONTRACTS.md` or `plan/TESTS.md`. The signatures in this directory are local to these drafts, not proposed public contracts. Use your copy of those documents to settle names, phase order, numerical policy and diagnostics. Do not copy this workspace's `index.html` over newer source or authoritative legacy fixtures. Do not update `PHASE`, `SPEC`, the lock files or official status based on this draft.

## Entry points

- **Node 20+**: `import { solveSheet } from './draft/solve-sheet.mjs'`. Call `solveSheet(text, { workLimit, nodeLimit, maxBits })`. The returned draft object is cloneable. Exact displayed values are integer or fraction strings; core certificates use BigInt fractions.
- **Browser**: serve the project directory over HTTP and open `draft/try.html`. This separate page talks to `solve-worker.mjs` via `worker-client.mjs`; it does not read or write saved sheets. Its synchronous fallback is for worker startup failures. It is not the final disk build or PWA.
- **Port order**: point `parseSheet` and the exact, quadratic and root adapters at the official contracts and wire the draft engine behind the project's corpus before replacing any old route. Keep the preview and result tags out of the public application until gated.

Example draft inputs to try locally:

```text
x = ?
3x = 1
```

```text
x = ?
minimize x^2 - 4x + 9
```

```text
x = ?
x^2 = 2
x between 1 and 2
```

## New integration code

| File | Reusable work | Integration caveat |
| --- | --- | --- |
| `sheet.mjs` | Two-pass source-aware sheet parsing: phrase matching, asks and guesses, goals, declarations, chained and between bounds, topological definitions, cycle warnings | Draft diagnostics have spans and messages, not contract codes/fixes. Not fully compatible with legacy syntax or automatic free-input selection. Lists, tables, dates, conditionals, discrete domains, and unit grammar are not wired. |
| `two-phase.mjs` | Exact two-phase simplex for small normalized LPs, using a lexicographic artificial objective and independent final certificate checks | Recomputes exact bases, not suitable for scaling. Returned basis can include artificial columns. Add a bit-growth cap to reduced-cost/certificate arithmetic and verify the row/column normalization against original statements. |
| `solve-sheet.mjs` | Normalizes free variables and slack columns, dispatches affine/convex quadratic/root cases, maps exact LP answers back to names, and performs the independent numeric audit | Bounded depth-first integer branching uses exact relaxation witnesses internally but does not emit a checkable tree proof. An unbounded integer relaxation remains inconclusive. Strict relations, explicit tolerances, unsupported nonlinear goals, non-affine displays and legacy starting-guess behavior need contract integration. |
| `solve-quadratic.mjs` | Constructs the rational Hessian and constraints and enumerates small active sets until a KKT certificate checks | Does not determine infeasibility, uniqueness, or unboundedness. Dependent equality rows and singular KKT systems can be inconclusive. |
| `solve-roots.mjs` | Converts affine axis-aligned sheet bounds and equality residuals into the interval root driver | Requires finite, exactly representable box endpoints and a square system. No general inequality filter or transcendental proof. |
| `solve-worker.mjs`, `try.html`, `try.mjs`, `try.css` | Browser-facing draft workflow, cancellation, diagnostics and result display | Separate from the real editor. No persistence, install registration or print/export integration. |

## Code to port

| File | Reusable work | Integration caveat |
| --- | --- | --- |
| `extract.mjs` | Marker-based, dependency-free split of the supplied HTML into engine/UI modules, stylesheet, HTML shell and disk artifact | Run against a matching copy with `node draft/extract.mjs index.html draft/split`. It refuses existing output files. This is a staging bootstrap, not the final module bundler or oracle extractor. The legacy behavior, including trust bugs, remains unchanged. |
| `expression.mjs` | Token positions in original UTF-16 offsets, numeric source spelling, expression AST, precedence, implicit multiplication and float evaluation | The draft statement parser is separate. Map diagnostics/codes to the contracts; review compatibility for `name(...)`, unary signs and function arity. Do not reuse this evaluator as the independent auditor. |
| `polynomial.mjs` | Rational coefficients for bounded-degree algebra, memoized substitution of acyclic definitions, conservative refusal of calls and variable denominators | Keys are sorted JSON arrays of variable names; empty array means constant. Adapt to contract slots and guard bit growth. `null` means unsupported/budget, not a proven nonlinear classification. |
| `worker-client.mjs` | Off-thread request lifecycle, termination on supersession, stale-message guards, delayed busy callback and startup fallback | Use the actual wire protocol; send cloneable state only. Cancellation cannot interrupt synchronous fallback once it starts. The caller must invalidate current painting on every edit, including during debounce. |
| `exact.mjs` | Reduced BigInt fractions, literal parsing, budgeted exact basis solve, optimality/Farkas/ray checks | LP checker expects **maximize c·x, Ax=b, x≥0**. It checks a supplied witness; does not generate it. Normalize free variables/row senses and audit that mapping before assigning trust. Add a verification bit/work cap before accepting large payloads. |
| `quadratic.mjs` | Exact PSD test, active-set KKT candidate reconstruction, exact convex KKT check | Convention: **minimize ½xᵀHx+cᵀx**, `Ax=b`, `Gx≤h`. `fitActiveSet` is not an active-set search. A singular KKT block is inconclusive, not proof of multiple optima. Add bit-length bounds to PSD elimination. |
| `interval.mjs` | Adjacent float stepping, outward-rounded basic operations and a Krawczyk box predicate | Caller supplies sound enclosures on the entire box and a point-value enclosure, not samples or raw float residuals. Division through zero gives unresolved. No transcendental proof is implemented; the root coverage driver is separate. |
| `search.mjs` | Deterministic boxed-minimum search bookkeeping and a rechecked deletion filter for line conflicts | Callbacks must supply rigorous lower bounds, excluded-box proofs, feasible upper bounds, and certified feasibility decisions. The search output is evidence only, not a trust decision. No suggested edit is generated. |
| `differentiate.mjs` | Forward Jacobian and reverse gradient from a shared AST tape; definitions, named unknowns and nonsmooth-case detection | A `null` derivative is unavailable, not zero; integrate a contract-approved iterative fallback. No sparse-row optimization yet. |
| `audit.mjs` | Independent stack-based AST evaluation and point audits for definitions, rules, finite results and whole-number residuals | The parser is still shared. Audit original row construction separately; give it dependency-ordered definitions, original relations and contract tolerances. It does not assign trust. |
| `interval-system.mjs`, `roots.mjs` | Verified decimal endpoint enclosure, interval Jacobians and a work-budgeted Krawczyk search over a bounded square system | Covers arithmetic ASTs with bounded integer literal powers. Unsupported calls, singular and boundary roots can remain unresolved. Overlapping valid enclosures are exposed, not counted as distinct. Inequality filtering and enclosure-width refinement not implemented. |
| `sensitivity.mjs` | Exact dual slope and allowable RHS range for a supplied optimal basis and perturbation direction | Reports a fixed-basis range, not a general coefficient-sensitivity result. Null endpoint means unbounded in that direction. Map direction to user units and confirm with re-solves before display. |
| `revised-lp.mjs` | Dense revised primal kernel, pivoted LU and transposed solve, candidate basis and ray extraction from a supplied feasible basis | Refactors every pivot. No phase I, sparse updates, presolve, cuts or integer search; not a performance solution. Outputs are floating-point candidates only. |
| `units.mjs` | Exact conversion factors, dimension-vector algebra and compatible quantity arithmetic | Vocabulary is provisional. No tokenizer integration, compound syntax, inference for unknowns, offset units or exchange rates. |
| `sharing.mjs` | Bounded versioned sheet links, CSV export and in-memory undo/redo | CSV's spreadsheet-safe default escapes formula-like text and is not a byte-for-byte text round-trip. No storage migration, JSON result export or named-sheet persistence. Import links into a working copy without replacing the saved sheet. |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Scoped static shell cache, install metadata and icon | Align the precache list with the actual module graph; register on hosted HTTPS only. Bump the version per build and verify icons/installability on target browsers. Not wired to the app. |
| `accessibility.mjs` | Debounced line-result announcer and native keyboard-operable copy button helper | Supply a separate polite live region and refresh after a solve. Still need focus styling, contrast verification, plot alternative and screen-reader checks. |

## Integration checklist by workstream

- **Baseline / G3, G5.** Freeze the original bytes and extract the oracle before any fix. At the numeric integer leaf near `index.html:611`, use a copy of the candidate vector, round declared integer coordinates, then recompute original rows, integrality and objective at that vector. Reject a failed rounded point as incumbent and do not prune from it. In finalization near `:546`, require finite, independently checked values before a verified label. Keep original assertions separate from later changed-trust expectations.
- **Parser / G1, G2, G7.** Replace `prep` phrases with context-sensitive token matching while retaining each phrase's span; don't globally rewrite names. Preserve chained-rule line ownership, cycle handling and the explicit/automatic free-input distinction. Route to LP only from symbolic evidence, never samples. Write a separate evaluator from the grammar and validate source-to-normal-form mapping. Wire forward AD for LM residuals and reverse AD for the goal/sparse rows; treat nondifferentiable points and domain violations explicitly, never as zero derivatives.
- **Worker.** Keep `build`/`solve` DOM-free. The legacy UI still needs closures for rendering each rule and generating plots, so retain a render-only model on the main thread or move projections to the worker per the contract. The worker should return only the contracted result plus projection data if applicable. Keep disk fallback separate from hosted service-worker registration.
- **Exact LP / G4.** Return basis and witness information from the float solver as candidates. Solve the original normalized basis and transpose system in rationals, pad nonbasic variables with zero, and validate with `checkStandardLP`. A singular, over-budget or failed certificate must not inherit `proven` from path selection. Do not treat certified LP relaxations or a rounded MILP incumbent as a certificate for the entire integer tree. Explicit tolerances follow the contract, not an inferred BigInt policy.
- **Sensitivity and explanations.** Track row polarity, scaling, user units and original line IDs, including two rows for chained limits. Compare one-sided objective deltas in the original units against the proposed prices. Keep unsupported coefficient perturbations and degenerate bases visibly unsupported. Group IIS deletions by source line, and display an edit only after reparsing and verifying feasibility of the actually edited text.
- **Scale.** Preserve the exact/public LP interface. Implement the sparse revised core behind it with reversible presolve and scheduled refactorization, and compare output against the original core before switching. Benchmark normalization, solve and verification separately; ensure an early stop keeps a valid bound. Use the included dense revised kernel as a reference, not as the final performance path.
- **Nonlinear proofs.** Split a bounded domain with overlapping closed child boxes; remove boxes only with certified exclusion, and do not count overlapping root enclosures as distinct without evidence. For global objectives keep an audited incumbent and the best rigorous bound across all open and tolerance-retired regions. Repeated roots, unresolved domains, and unsupported transcendental enclosures remain unresolved. An approximate KKT residual alone does not prove global optimality.
- **Language and units.** Add each feature under the contract's grammar separately. The lexer already keeps `1..12` distinct from decimal literals. Keep dimensions separate from numerical scaling; resolve number/name adjacency before treating it as a unit. Distinguish strict integer bounds from continuous suprema without claiming an unattained optimum was reached. No language feature beyond the draft expression lexer is wired.
- **Corpus / G6, sharing, accessibility.** Keep expected values sourced independently and scope determinism to the documented runtime and non-timing fields. Preserve browser-local sheets on hash import, avoid rendering user-controlled markup, and keep export encodings versioned. The legacy result spans are click-only, and the verdict region is replaced frequently: provide keyboard-copy controls and a separate succinct announcement. Keep sharing, installability, undo, and accessibility indicators open until their gates pass.

No tests or phase gates were run for this handoff. Nothing was deployed.
