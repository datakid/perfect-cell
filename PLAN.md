# Perfect Cell: plan to finish the spec

**Basis.** Written from one full read of `index.html` (840 lines). Nothing was executed or tested. Findings marked *traced* were followed through the code by hand: confirm each with a test before relying on it.

**Purpose.** Brief for the planner (Opus). For each of the 15 open spec items it gives what the item means, when it counts as done, what must be decided before anyone builds, and the safeguards. It contains no code on purpose.

---

## 1. Where the app is today

One HTML file with a DOM-free engine and a UI.

- `prep` rewrites plain words into symbols with about a dozen regex passes ("at least" becomes `>=`), then classifies the line: goal, ask, whole-number declaration, tolerance, or relation.
- `compile` is a recursive-descent parser that returns closures. No tree is kept and no source positions survive.
- `build` gives every name a slot. `name = expression` is a definition unless the name is marked free. Definition cycles become equations. Everything else is a rule. Names without a definition are the unknowns.
- `solve` probes for linearity numerically. Linear sheets go to a dense two-phase tableau simplex (Bland rule), plus depth-first branch and bound for whole numbers. Everything else goes to Levenberg-Marquardt (equations) or augmented Lagrangian with BFGS (goals), with seeded multi-start.
- An audit recomputes every rule at the reported values, and a trust label is attached.

The in-app spec lists 9 items as built and 15 as next.

## 2. Gaps in the "built" items (close these first)

| # | Finding | Why it matters |
|---|---|---|
| G1 | *Traced:* linearity is probed at 0, ±1024 and three points inside ±50. A rule with a kink outside that range passes as linear. The sheet `y <= min(x, 5000)` / `maximize y` is accepted as linear, the simplex reports unbounded, and the result is labelled **proven**. The true maximum is 5000. | A wrong answer with the strongest label. The audit cannot catch it because an unbounded result has no point to audit. A proven-infeasible result is partly protected (a feasible point found numerically cancels it, non-integer sheets only). |
| G2 | The audit uses the same compiled closures as the numeric solvers. It is independent of the simplex matrix only. | "Code the solvers do not share" is half true. A parser or evaluator bug passes the audit. |
| G3 | *Traced:* on the numeric whole-number path, values are rounded after the feasibility check, and the label is set from the status, not from the final residual. | "Verified" can ship with a residual above the audit tolerance. |
| G4 | "Proven" today means floating-point simplex with fixed epsilons, not exact arithmetic. | The label promises more than the method gives until item 2 lands. |
| G5 | The built-in tests only run under `navigator.webdriver` and print "want / got" lines. Nothing asserts pass or fail. | There is no regression net. Every item below needs one. |
| G6 | "Bit for bit" holds on one JS engine. `Math.sin`, `Math.pow`, `Math.exp` are not required to give identical bits across engines. | The determinism claim needs a stated scope. |
| G7 | Silent reinterpretations: an unknown function name followed by `(` becomes multiplication by a new unknown (`sqr(x)` is `sqr * x`); `$ € £` are deleted; a variable named `above`, `under`, `plus` or `is` is rewritten into an operator; a typo in a name creates a new unknown. | Contradicts the Errors item, and items 8 and 9 will collide with these rules. |

## 3. Decisions that cut across everything (decide once, up front)

1. **Trust ladder.** Today: proven, verified, unproven. Intervals and gaps add new kinds of certainty. Suggested ladder: *proven exact* (rational certificate), *proven enclosed* (interval proof, with a width), *verified* (rechecked at the values), *unproven*. Rule to adopt: the label is computed from a certificate checked by the auditor, never set by the path that produced the number.
2. **Single file.** The footer promises it. A worker can live in the same file (built from a Blob). A service worker cannot, so "installable offline" needs a second file. A 300-sheet corpus adds tens of kilobytes. Decide: strict single file, or single file plus optional companions when hosted. Decide also whether development happens in separate source files that are joined, because cheaper models edit one 300 KB file badly.
3. **Result contract version.** Add a version field and structured diagnostics `{line, column range, severity, code, message, fix}` in place of free-text notes. JSON export, the worker and the corpus all depend on this shape. `Infinity`, `NaN` and typed arrays need a defined JSON form.
4. **Tolerance versus exactness.** With `tolerance 1e-3` a sheet that is exactly infeasible is accepted today. Decide whether a user tolerance switches the exact path off or only applies on the numeric path.
5. **Budgets.** One work-unit currency across all solvers, a default per solver, a user override, and a defined result when a budget runs out (partial answer, weaker label, a note that says so).
6. **Language compatibility.** Every sheet that works today either keeps its meaning or gets an explicit error with a fix. Never a silent change.

## 4. Build order

| Phase | Items | Reason |
|---|---|---|
| 0 | Assertions, golden snapshots of today's results, corpus skeleton, G3 and G5 | Nothing else is safe to change without it. |
| 1 | AST (1) and Errors (10) together, then symbolic classification | Fixes G1, G2, G7. Everything in phases 3 to 6 needs the tree and the positions. |
| 2 | Worker (12) | Must exist before slow solvers land. |
| 3 | Exact arithmetic (2), then Sensitivity (7) and Explain infeasible (6) | Written against a fixed LP interface: status, values, basis, duals, ray or infeasibility certificate. |
| 4 | Scale (11) | Replaces the LP core behind that interface. Phase 3 tests must pass unchanged. |
| 5 | Quadratic goals (5), convex promotion, interval roots (3), interval global optimum (4) | Share the derivative and interval back ends. |
| 6 | Language (9), then Units (8) | Highest regression risk, so after the solver cores are stable. |
| Any time after 0 | Accessibility (15), Sharing (14) | UI only. Sharing's JSON export waits for decision 3. |

The test corpus (13) grows in every phase and is finished last.

## 5. The 15 open items

Effort tags are my estimates: S, M, L, XL.

### 1. AST and exact derivatives (L)
**Means.** The parser returns a tree with source positions. Separate back ends walk it: fast float evaluation, derivatives (forward for Jacobians, reverse for gradients), intervals, rationals, unit checking. Each rule is classified by structure after definitions are substituted: constant, affine, quadratic, polynomial, smooth, non-smooth (`abs`, `min`, `max`, `round`, `floor`, `ceil`, `sign`). Linear coefficients are read off the tree, exactly.
**Done when.** Numeric probing is deleted. G1 is classified nonlinear. Every sheet in the corpus gives the same value as the closure evaluator, bit for bit, on the same engine. Finite-difference derivatives are gone from LM and BFGS.
**Must decide.** Node set and how positions map back through the plain-word phrases. Whether definitions are substituted as a shared graph (avoids blow-up). Classification is conservative: when unsure, the weaker class. Whether to simplify at all (`x - x`, `0 * x^2`): suggest no. Evaluation speed target against today's closures.
**Safeguards.** Keep the old evaluator until a differential test over the corpus plus random expressions agrees. Check derivatives against finite differences in tests only. The auditor gets its own evaluator, written separately from the solver's (closes G2).

### 2. Exact arithmetic (L)
**Means.** On linear sheets, numbers are BigInt fractions from the literal onward: `4.50` is 9/2, `6.5%` is 13/200. The proven label then rests on an exact certificate.
**Done when.** Optimal: the final basis is re-solved exactly and primal and dual feasibility hold exactly. Infeasible: an exact certificate (a combination of rules that gives a contradiction). Unbounded: an exact ray. `x = 1/3` shows 1/3.
**Must decide.** Method: suggest float simplex finds the basis, rationals verify it and continue pivoting only if it fails; full rational simplex is too slow. What happens with `pi`, `sqrt(2)` or a measured decimal in a linear sheet (fall back to verified, or treat the double as exact). Whole numbers: exact LP at every node or only for the final answer, and what label each gives. Display rule: terminating decimals as decimals, others as fraction plus approximation, a cap on denominator size. What Copy puts on the clipboard. A bit-length budget.
**Safeguards.** Rationals always reduced. A failed exact check downgrades the label, never hides the answer. Corpus cases with known fraction answers and with degenerate bases.

### 3. Proven nonlinear roots (XL)
**Means.** For n equations in n unknowns, each reported root comes with a box and a proof that exactly one root lies inside it. Inside a stated search box, every root is found.
**Done when.** Each root has an enclosure width. The result says either "all roots in the box" (coverage complete) or "search incomplete" with the unresolved regions listed. Repeated roots such as `x^2 = 0` are reported as candidates that cannot be proven.
**Must decide.** Where the box comes from (user bounds, or a stated default). Limit on n (cost is exponential: suggest 4 to 6). How rounding is made safe: JS cannot set the rounding mode, so each operation widens outward, and `sin`, `exp`, `pow` need an assumed error bound, which is the weak link of the proof and must be stated in the UI. Domain handling for `sqrt`, `ln` and division by an interval containing zero. How inequalities filter roots.
**Safeguards.** Intervals tested for containment against high-precision reference values. Any domain doubt gives "unresolved", never "no root". Label is proven enclosed, not proven exact.

### 4. Proven nonlinear optimum (XL)
**Means.** Two routes. Convex sheets (recognised from the tree by composition rules) are promoted because a local optimum of a convex problem is global. Other sheets get interval branch and bound inside a box, which returns best value found, a proven bound, and the gap between them.
**Done when.** A convex sheet shows the stronger label with the reason. A non-convex sheet shows value, bound, gap and box, and is called proven only when the gap is within tolerance.
**Must decide.** The convexity rule table, conservative by design. What certificate a convex result needs in floating point (optimality conditions within tolerance is not a proof: decide the label). Box source, as in item 3. Budget and the wording when it runs out. Whether whole-number sheets are in scope.
**Safeguards.** Unknown curvature means not convex. Corpus of non-convex traps with several local optima where the old path stops at the wrong one.

### 5. Quadratic goals (M)
**Means.** A dedicated solver for a quadratic goal with linear rules.
**Done when.** The class is detected from the tree. Convexity is tested on the exact matrix of second derivatives. Convex cases are proven by checking the optimality conditions, which are linear and can therefore be verified in rationals. Non-convex cases go to the numeric path as unproven. A flat direction is reported as "many optima".
**Must decide.** Method (active set suits small exact problems). Whole numbers with a quadratic goal: in or out. Tolerance for the convexity test when coefficients are not rational.
**Safeguards.** Compare against the existing numeric path on convex cases. Include semidefinite and degenerate cases.

### 6. Explain infeasible (M)
**Means.** When no solution exists, name the lines that conflict and one change that fixes it.
**Done when.** The highlighted lines are infeasible on their own, and removing any one of them makes the rest feasible; both facts are re-solved before display. The suggested change ("line 6: 400 to 425") is re-solved and confirmed before it is shown.
**Must decide.** "Smallest" must mean irreducible. True minimum size is intractable in general. How lines map to rows: `a <= x <= b` is two rows, and definitions are substituted, so decide whether the input lines behind a row are highlighted too. What "cheapest" measures (relative change is unit-free). Behaviour when infeasibility is only unproven (numeric path): label the explanation unproven or do not offer it.
**Safeguards.** Budget, since the filter costs about one solve per line. Never show an unverified fix.

### 7. Sensitivity (M)
**Means.** For each tight rule, the shadow price: how much the goal moves per unit of that limit, and over what range. For each named input, how far it can move before the set of tight rules changes.
**Done when.** Prices are in the user's units, with the sign stated in words ("one more hour adds 3.2 profit"). Every price is checked by a re-solve with a nudged limit before display.
**Must decide.** "Answer changes" must mean the set of tight rules changes, since values move with any nudge. Degenerate optima have different prices up and down: show both or flag. Inputs that multiply unknowns sit in the matrix, not the right-hand side, and need re-solving or parametric analysis. Whole-number sheets have no prices: hide, or show re-solve differences labelled as such. Nonlinear sheets: the multipliers already exist inside the augmented Lagrangian loop and are discarded today: show as local estimates or not at all.
**Safeguards.** Internal row and goal scaling must be undone. Tests for max and min, `<=` and `>=`, and degenerate cases.

### 8. Units (XL)
**Means.** Numbers carry dimensions. Compatible units convert; incompatible ones are refused with an error.
**Done when.** `5 kg + 300 g` works, `3 m + 2 s` is an error with a position, results print in a sensible unit, and unknowns get their dimension by inference.
**Must decide.** The grammar collision first: today `5 kg` means 5 times a variable named kg, and `45 chairs` in the examples relies on that. Suggest a fixed unit table, a unit recognised only directly after a number, a sheet variable of the same name wins, and a warning on the clash. Single letters (`m`, `s`, `g`, `h`) are the hard cases. Also: the base set; currencies as separate dimensions with no exchange rates offline (today the symbols are deleted); temperature offsets (suggest out of scope); the conversion syntax (`in` is also inch); functions (`sin` needs a pure number, `sqrt` halves exponents, a variable exponent needs a pure base); which unit a result prints in; whether the solver works in base units (scaling affects conditioning).
**Safeguards.** Units are checked on the tree before any solving. All existing examples must mean the same as before.

### 9. Language (XL, split into sub-items)
**Means and decisions, per feature.**
- *if/then/else:* non-smooth, so the sheet leaves the linear, quadratic and convex classes and the label must drop. Decide whether conditions on unknowns are allowed at all.
- *Lists, `sum`, `avg`:* decide whether lists hold constants only or unknowns too, and whether arithmetic applies element by element.
- *Ranges `1..12`:* the current number pattern reads `1.` then `.12`. The tokenizer must handle this first.
- *Pasted tables:* define what a table becomes (named columns as lists), the separator, the header row.
- *Dates:* ISO format only, arithmetic in days. Locale formats are ambiguous.
- *`x in {1,2,5}`:* a discrete set. Decide enumeration versus conversion to whole-number rules.
- *Strict inequalities:* exact on whole numbers (`x < 5` is `x <= 4`). On continuous sheets, when the optimum sits on a strict edge, report "approached, not reached".

**Done when.** Each feature has a grammar entry, a class it produces, an effect on the trust label, and corpus cases including error cases.
**Safeguards.** Ship one feature at a time behind the corpus. No feature may change the meaning of an existing sheet.

### 10. Errors (M, built with item 1)
**Means.** Every unreadable line points at the exact character and offers one fix. Nothing is reinterpreted silently. A name used once gets a warning.
**Done when.** Each diagnostic has line, column range, a stable code, a message and at most one fix that can be applied. Every G7 case is an error or a visible warning. Warnings do not block solving.
**Must decide.** The catalogue of error codes. The suggestion rule (edit distance over names and functions, a threshold, no guess when two candidates tie). Which reinterpretations stay as visible notes (strict inequalities, automatic choice of the free input, a superseded goal). Whether "used once" also fires for names declared free on purpose (it should not).
**Safeguards.** Requires the regex rewriting in `prep` to be replaced by a tokenizer over the original text, otherwise positions are wrong. A test per code.

### 11. Scale (XL)
**Means.** 500 unknowns and 2000 rules in under 200 ms.
**Done when.** A stated benchmark set (problem families, density, machine, browser, median of N runs) meets the target, and results match the old core on the whole corpus.
**Must decide.** The benchmark definition, since without one the number is meaningless. Whole-number sheets cannot be promised in 200 ms: restate as "relaxation within 200 ms, then budgeted search with a reported gap". Sparse or dense storage. Presolve steps, each of which must be reversible so answers, prices and explanations map back to the user's lines. Which cuts. How exact verification (item 2) fits the time target.
**Safeguards.** The new core sits behind the phase 3 interface and runs side by side with the old tableau until they agree. Today's core splits each free variable in two, rebuilds the tableau at every search node and uses the slowest safe pivot rule, so expect a rewrite, not a tune-up. Refactorisation on a schedule and a residual check after it.

### 12. Worker (M)
**Means.** Solving happens off the main thread and can be cancelled.
**Done when.** Typing stays responsive during a five-second solve. A new edit cancels the old solve. A late result is never painted (sequence numbers). Progress shows after a short delay. A budget stop gives a labelled partial result. Opening the file from disk still works, with a main-thread fallback if a worker cannot start. Results equal the main-thread results exactly.
**Must decide.** Cancel by terminate and restart (simple, suggested) or by cooperative checks. Closures cannot cross to a worker, and the result column and the plot call model closures on the main thread today: either both sides build from the text, or the worker returns per-line values and plot samples as plain data.
**Safeguards.** The engine must touch no DOM (true today apart from `performance.now`, which workers have). Test rapid typing, cancel during solve, and worker start failure.

### 13. Test corpus (L, runs through every phase)
**Means.** 300 sheets with known answers, runnable in CI and in the app with `?selftest`.
**Done when.** Each case states sheet text, expected status, expected label, expected values with a per-case tolerance, and where the answer came from. The runner counts pass and fail and exits non-zero in CI.
**Must decide.** Source of truth (hand-derived exact answers, or an independent reference solver run offline, recorded per case). The split across linear, whole-number, roots, nonlinear goals, language, errors, and adversarial cases (G1-style traps, degenerate and cycling LPs, bad scaling, near-infeasible, repeated roots). Embedded in the file or a companion file. Severity: a correct value with a weaker label is a warning; a wrong value labelled proven blocks release.
**Safeguards.** "Must not claim" cases that fail if the engine says proven. The engine section delimited so a Node runner can extract it. Answers never generated by the engine under test.

### 14. Sharing (M)
**Means.** Sheet in the URL hash, CSV and JSON export, print view, installable offline, undo history per sheet.
**Done when.** A link reproduces the sheet exactly. Exports round-trip. Print shows sheet, results and verdict on paper. Undo survives loading an example.
**Must decide.** Hash encoding, compression and a length limit. Which wins when a link is opened and a saved sheet exists: the saved sheet must not be lost (today only one previous sheet is kept). "Per sheet" implies several named sheets: define that model, its storage and its limits. What CSV contains. Install needs a manifest and a service worker file (decision 2). Undo: setting the textarea value from code wipes native undo, so the app needs its own history.
**Safeguards.** Sheet text from a link is untrusted. From reading, the highlighter escapes `<`, `>` and `&` and all names and messages pass through an escape; keep that true with a test that loads a sheet containing markup. Storage failures must not lose the current sheet.

### 15. Accessibility (S to M)
**Means.** Full keyboard use, results announced per line, AA contrast in both themes.
**Done when.** Every action is reachable by keyboard. Moving to a line announces that line's result once. The verdict announces a summary, not its whole content on every keystroke. Every text and background pair measures at least 4.5:1 in all four theme and skin combinations.
**Must decide.** The announcement rule and its debounce. A keyboard path for copying a line result (those are click-only spans today). Whether the plot gets a text alternative with the key values.
**Safeguards.** By my arithmetic the muted text in the light sharp theme is about 4.5:1, at the limit, and the line numbers (60% opacity) and placeholder (55%) fall below it: measure all of them. The whole verdict panel is a live region and is replaced on each solve, which is noisy for a screen reader.

## 6. Standing rules for whoever builds

1. No change merges with a failing corpus. New behaviour arrives with new cases.
2. A weaker label is acceptable. A wrong value with a strong label is never acceptable.
3. Old and new implementations run side by side until they agree, then the old one is removed.
4. Every fallback is visible in the result notes.
5. No clock-based cut-offs. Work budgets only.
6. No feature changes what an existing sheet means without an explicit error or warning.
