# STATUS

Branch: `sonnet-a`. Phase: 0 gate passes. `PHASE` stays 0 while phase 1 is in progress, because the phase 1 gate also needs the golden comparison and bundle parity added to the locked `tools/check.mjs` (see "Needs human" 2). The phase 0 gate is run after every step.

## In progress

Phase 1, working from the step order derived from `PLAN.md` section 4 and `CONTRACTS.md` (there is no `plan/BUILD-PLAN.md`, see "Needs human" 1). Derived order:

- [x] p1.s1 module split, bundler, dist, browser parity (done, below)
- [x] p1.s2 lexer, phrase table, statements (U-lex-legacy, U-stmt-legacy), done, below
- [x] p1.s3 parser, AST, float back end (P-expr bit equality), done, below
- [x] p1.s4 `build` rewired onto `statement`, `parse` and `compileFloat`; error diagnostics with codes and spans (done, below)
- [x] p1.s5 model-level diagnostics, fixes and the display of warnings and infos (done, below)
- [x] p1.s6 structural classification and affine extraction; the probe no longer decides (G1) (done, below)
- [x] p1.s7 result v2, independent audit evaluator and residual, certify, JSON codec (done, below)
- [x] p1.s8 exact derivatives in LM, BFGS and the augmented Lagrangian (golden strength `close`) (done, below)
- [x] p1.s9 phase 1 gate: relock `check.mjs`, golden for the new engine, parity, mutants, `PHASE` to 1 (done, below)

## Done

- [x] p1.s1 (see "Phase 1 step 1" below)

Step names are this builder's own, because `plan/BUILD-PLAN.md` is not in the delivered snapshot. Content comes from `plan/TESTS.md` sections 1 to 5.

- [x] p0.s1 legacy copy, oracle extractor, test library, golden sheets, golden snapshot, `allowed.json`
- [x] p0.s2 reference solvers `hp.mjs` and `brute.mjs`, seed corpus (66 cases), `tools/check.mjs`, `tools/lint.mjs`, `tools/mutate.mjs`, lock, ratchet, known legacy failures, unit tests for all of it

Gate, exactly as printed:

```
CHECK phase=0 lint=ok unit=80/80 props=0/0 corpus=66/66 (warn 0, expected-fail 5) golden=74/74 parity=na lock=ok ratchet=61>=61 RESULT=PASS
MUTATE phase=0 killed=0/0 RESULT=PASS
```

Negative checks run by hand on throw-away copies, each ended in `RESULT=FAIL`: edited `allowed.json`; weakened a case value; weakened a case severity; edited the oracle; edited the legacy copy; edited the test library; added a comment to a tool; added a skipped test; emptied a test file; shortened the known-failure list; added a non-`adv`/`words` id to it; tampered with the golden snapshot; deleted a unit test; ran phase 1 with no engine. Eight hand mutations of `tools/check.mjs` are each caught by a unit test.

Files touched: `package.json`, `PHASE`, `legacy/index.html`, `tools/{extract-legacy,snapshot,check,lint,mutate}.mjs`, `tests/lib/t.mjs`, `tests/oracle/legacy.js`, `tests/reference/{hp,brute}.mjs`, `tests/corpus/*.json`, `tests/golden/{sheets.txt,phase0.json,allowed.json}`, `tests/unit/*.test.mjs`, `tests/{LOCK.sha256,ratchet.json,mutants.json}`, plan documents, notes.

Known legacy failures on the oracle (locked): `adv-001`, `adv-002`, `adv-004`, `words-003`, `words-004`. They are expected to fail now and are required to pass from phase 1.

## Phase 1 step 1: split, bundle, parity

`index.html` is now a thin shell (markup, the inline theme script, a stylesheet link, `src/main.js` as a module). The engine moved to `src/engine/` and `src/data/`; the UI to `src/ui/` and `src/main.js`. Code was moved from exact legacy lines by throw-away scripts; the only edits are listed here. `tools/build.mjs` bundles the modules (each in a strict scope) into `dist/perfect-cell.html`, with the engine between `/*ENGINE-BEGIN*/` and `/*ENGINE-END*/`; `tools/serve.mjs` serves the repo for the module entry.

Evidence: the split engine gives the oracle snapshot on all 74 golden sheets and on all corpus sheets; the engine section of dist, run in a `node:vm` context, gives the same; `tests/browser/legacy-parity.test.mjs` drives the legacy page, the dist file and the module page through 28 interaction steps in Chromium and compares DOM state exactly and screenshots to within 64 pixels (rounded-corner anti-aliasing noise measured at up to 22 pixels); a one-unit colour change in a scratch copy fails it at 8003 pixels.

Edits to moved code, all behaviour-neutral:
- `R.trust = x` became `setTrust(R, x)` (`engine/result.js`, lint L1); the build-time error record is made by `diag()` (`engine/diagnostics.js`, lint L8).
- `IDENT` and `RELRE` split into two declarations; every `innerHTML` assignment takes its value from a function named `...Html` (lint L12); chip definitions moved to `data/examples.js` as `CHIPS` (lint L6 allows example texts).
- UI functions take `M`, `SOL`, `pv` as parameters instead of reading globals; `row`, `plot`, `verdict` and `paint` bodies are unchanged.
- Removed: the `navigator.webdriver` console self-test blocks at the end of the legacy script (they printed `[coretest]`, `[selftest]`, `[toltest]`, `[determinism]` lines; `console.log` is banned in `src/` by L13 and the golden snapshot and corpus replace them), and the one CSS comment.
- `ui/editor.js` imports `FN` from `engine/constants.js` for function-name highlighting until highlighting is driven by tokens.

Lint relock: `tools/lint.mjs` had a scanner bug (identifier tokens were never recognised, so a `/` after a name was read as a regex start and blanked the rest of the line, hiding violations). Found by the differential test on real code. Fixed, regression tests added, relocked:
- `tools/lint.mjs` old `b373c26ab3067daf100c2fa8266abb0af1d08fca53d6f741917ea0b4a7b77e43`
- `tools/lint.mjs` new `edcf28a438bfdb0263a71b4c856ff989348527fb0ce90528bdbcd391cfbac748`

## Phase 1 step 2: lexer, phrases, statements

New modules `src/engine/parse/phrases.js`, `lexer.js`, `statements.js`. They are not wired into `build` yet (that is p1.s4), so the app and `dist` are unchanged; the legacy `prep` now lives privately in `model/build.js` until then.

Method: `phrases.js` applies the legacy replacements in the legacy order on the same text, but keeps, for every rewritten character, the original start and end column and the id of the phrase it came from. `statements.js` classifies with the legacy regexes in the legacy order (so the kind of every line matches by construction) and cuts token ranges out of that rewritten text. The lexer then yields tokens with original-column spans; a phrase is one `phrase` token covering all its words including a leading `is`/`are`; `expandPhrases` turns `^2`, `% *` and the operators into plain tokens with the phrase span. Tokens carry `raw` (original slice) and `text` (rewritten text); they differ only when a currency symbol was removed inside a name or number.

Evidence: `tests/unit/statements.test.mjs` compares kind, names, direction, vary list, guess, expression text and the full token sequence (against the legacy `tok`) with the oracle on every line of the 74 golden sheets and every corpus sheet, about 100 hand-picked edge lines, and 8000 seeded random lines built from the phrase vocabulary (all seven kinds at least 20 times each); span tests check exact columns, tabs, leading blanks, comments, currency and the `between` chain. Fourteen hand mutations of the three modules are each killed by at least one test.

Intended difference from legacy: `x squared.5` read as `x^2.5` (the inserted `2` fused with the following `.5`). The new lexer reads `^2` then `.5`, which the parser will reject. Documented by its own test and excluded from the fuzz comparison.

Found by the tests: tokens need a rewritten `text` field as well as `raw`; `between` operator spans had to be trimmed to the words they replace.

The reserved-word list (E_RESERVED_WORD) is deferred to p1.s4, where it is derived from the phrase table and statement keywords as `CONTRACTS.md` section 5 describes, instead of being typed by hand.

## Phase 1 step 3: parser, AST, float back end

New: `parse/ast.js` (node constructor, `children`, `walk`, `resolveNames`), `parse/parser.js` (`parse(tokens, line)` and `ParseError`), `eval/float.js` (`compileFloat`). Like step 2 they are not wired into `build` yet; the legacy `tok` and `compile` now sit privately in `model/build.js` until p1.s4.

The parser has the legacy grammar, precedence and associativity (power right-associative through unary, implicit multiplication after a number, `)` or `%` before a name, before `(`, and after `)` before a number) and builds nodes `{t, s, line, ...}` as in `CONTRACTS.md` 6.1. Errors are `ParseError` with a catalogue code, a span and arguments instead of the legacy lowercase messages: `E_UNFINISHED`, `E_MISSING_PAREN` (span is the insertion point at the end of the expression), `E_EXTRA_PAREN`, `E_UNKNOWN_CHAR`, `E_UNEXPECTED_TOKEN`, `E_JOIN_WORDS`, `E_BAD_NUMBER`, `E_FUNCTION_ARITY`. A name directly followed by `(` is marked `callLike` on the multiplication node; p1.s4 decides `E_UNKNOWN_FUNCTION` from it once sheet names are known.

Evidence: `tests/props/expr.test.mjs` runs 4000 seeded random expressions (a third of them damaged) through the legacy `compile` and the new parser plus `compileFloat` and requires the same accept or reject decision, the same slot numbering and names, and `Object.is` equal values at five points, including NaN, infinities and negative zero; every rule of every golden and corpus sheet is checked the same way. `tests/unit/parser.test.mjs` pins precedence, spans, error codes and spans, arity and the call-like mark. Seventeen hand mutations of the three modules are each killed.

Intended differences from legacy, all rejections of input legacy accepted or reported differently: a function called with the wrong number of arguments (`sqrt(4, 9)`, G7); a number directly followed by a lone `e` (`1e`, `2.5E`) is `E_BAD_NUMBER` where legacy read `1*e`; when legacy also rejects, these two checks may report earlier than legacy did; inherited names such as `constructor(` are plain names (legacy treated them as functions). Documented by tests.

## Phase 1 step 4: build on the new modules

`model/build.js` no longer contains the legacy `tok`, `compile` or `prep`. It takes each line through `statement`, `expandPhrases`, `parse`, `resolveNames` and `compileFloat`, keeps the legacy model shape (`names`, `idx`, `unk`, `out`, `cons`, `obj`, `run`, `holds`, `tol`, ...) and adds `diagnostics`. Error rows keep `{k:'err', err}` and gain `diag` with code, severity, line, span, message and fix. `diagnostics.js` now holds the catalogue messages for the codes in use. Slots are allocated in the legacy order, including the names consumed before a parse error (`touch`, using the parser's `consumed` count), so highlighting and numbering stay as before.

Evidence: on the 74 golden sheets the snapshot equals the oracle's on 73 and differs on `g7-arity` only (intended). `tests/props/build.test.mjs` builds 6000 random multi-line sheets in both engines and requires the same names, slots, line kinds, constraint operators, line numbers and variable sets, goal sign, label and line, flags, tolerances, error line and, for error-free sheets, bit-equal start vector, evaluation, constraint sides and scales; 400 random sheets are also solved by both and must give the same snapshot. The Chromium test still shows the legacy page, the dist file and the module page identical over 28 steps, plus a second check that error sheets differ only in message wording. The property test found two real bugs on the way (the `vary` statement lacked the list build reads; a line holding only a currency symbol crashed instead of reporting `E_UNFINISHED`), both fixed with tests. Twelve hand mutations of `build.js` are each killed.

Intended differences from legacy: wording of error messages (they now come from the catalogue, for example `Missing )` and `Line ends too early`); a function with the wrong number of arguments is an error (`g7-arity`); a number directly followed by a lone `e` is `E_BAD_NUMBER`. An empty side of a relation is `E_EMPTY_SIDE` (legacy said `unfinished`; same line).

## Phase 1 step 5: model-level diagnostics and their display

New in `build`: `E_UNKNOWN_FUNCTION` (a name directly followed by `(` that appears nowhere else in the sheet and is not declared; fix: the nearest function name), `E_RESERVED_WORD` (a keyword used as a name: on a line that fails to parse, the first reserved word whose renaming to `word_` makes the line parse; the retry runs with hints off so it cannot recurse), `W_NAME_USED_ONCE` (fix: nearest sheet name, only when the sheet has no errors), `W_REDEFINED_AS_RULE`, `W_GOAL_SUPERSEDED`, `W_CURRENCY_IGNORED` (one per symbol), `I_STRICT_AS_NONSTRICT` (one per `<` or `>`, including the phrase forms), `I_AUTO_FREE` (fix: append ` by changing name` before any comment), `I_CYCLE_AS_EQUATION`. Fixes were added to the codes from step 4: `E_MISSING_PAREN` (insert `)`), `E_EXTRA_PAREN` and `E_UNKNOWN_CHAR` (delete), `E_JOIN_WORDS` (`a_b`), `E_TOLERANCE_TWICE` (delete line). The reserved-word set sits in `parse/phrases.js` (every single word of the phrase table and statement keywords), the nearest-name rule (optimal string alignment, limit 1 for words of at most 4 letters else 2, unique minimum only, never the word itself) in `diagnostics.js`. The two legacy solver notes that these codes replace were removed from `solve.js`.

Page: warning lines get an amber `!` in the gutter, a wavy underline on the span, and the message after the value in the result column (full text as hover title); infos get a dotted underline and appear in the verdict notes (ordered strict, auto-free, cycle, de-duplicated by text). Error rows and the notice bar are as before. Checked by eye in light and dark themes.

Evidence: every fix, applied to its sheet, makes its own diagnostic disappear and leaves no error; the `allowed.json` facts for `g7-sqr`, `g7-cur`, `g7-above`, `g7-typo`, `g7-arity` hold (code, line, and `fixInsert` `price`); none of the seven built-in examples carries a diagnostic; twenty hand mutations of the diagnostics logic are each killed; `tests/browser/diagnostics-ui.test.mjs` checks gutter, markup and result column on the dist file and on the module page; the legacy parity test still passes with its documented normalisations.

Decisions (mine, as owner of this item):
- `W_REDEFINED_AS_RULE` is narrower than the catalogue row ("second `name = expr`"): it fires only when both lines are constants through the definitions, and never when the second line names what to change. Built-in examples 2 (Loan) and 4 (Fence) use a second value line as a target, so the literal rule put a warning on the app's own examples. `x = 1` then `x = 2` still warns.
- `W_NAME_USED_ONCE` follows the catalogue literally, so `x + y > 3` warns for both names.
- Info messages have no trailing period, as in the catalogue; the legacy notes ended with one.
- Not built: applying a fix from the page, and hover text on the underlines (the textarea sits above the highlight layer). `Fix` exists as data for the page to use later.
- `sqr(x) = 4` is now an error (G7), so it left the legacy-parity sheet list; the strict-inequality and name-once sheets in that list were rewritten to avoid the new marks.

## Phase 1 step 6: classification replaces the probe's decision (G1)

New: `classify/classify.js` (`classOf` with the rules of `CONTRACTS.md` 6.3 on the shared graph, memoised per slot, conservative, nothing simplified) and `eval/affine.js` (`affine(node, ctx)` returns `{c0, coef}` with coefficients per unknown position, and refuses a non-affine node). `build` now keeps the AST on definitions (`ast`), rules (`la`, `ra`) and the goal (`ast`), and exposes `classes` (`cons`, `obj`, `sheet`) and `affine(node)` on the model. `linear()` returns nothing unless the sheet class is affine or constant.

Row values: for an affine sheet `linear()` still takes the coefficients from the legacy finite-difference arithmetic wherever that agrees with the exact forms within 1e-9, so every golden sheet on the linear path stays bit-identical (the exact forms alone move the Loan example by 71 ulp, and `TESTS.md` 3.4 asks for bit identity until phase 3). Where the two disagree (probe noise on a coefficient that is exactly zero, for example `price = price - pi`) or the probe's sampling test fails on a sheet the classifier proves affine, the exact forms are used, so an affine sheet always reaches the linear solver. Phase 3 replaces both with rationals.

Evidence: golden sheets differ from the oracle only on `g1-kink`, `g7-sqr`, `g7-arity` (all intended); `y <= min(x, 5000)` is `nonsmooth`, runs the numeric path, answers `optimal`, `y = 5000`, trust local (legacy: `unbounded`, proven); `adv-001`, `adv-002` and `adv-004` now pass through the legacy-word adapter (the only corpus cases failing there are `words-003` and `words-004`, which need diagnostics in the result, step 7). `tests/props/classify.test.mjs` draws 3000 random expressions with three unknowns: everything classed constant or affine reproduces its values at seven points through its affine form (constants never vary), and more than 500 truly curved expressions are all classed beyond affine; fifteen hand mutations of classifier, affine forms and row builder are each killed.

Also in this step: a goal word followed by a bracket is a goal (`minimize (x - 3)^2` was read as a plain value by the legacy parser; `adv-004`). The short forms `max` and `min` keep the old rule, so `min(x, y) <= 5` and `max (x) + 1` stay relations. This is an intended difference from legacy and is excluded from the statement differential test.

Intended differences from legacy on the solver path: a sheet the probe took for linear but that is structurally not affine (`x * 0`, `max(b)` with one argument, `1 ^ b`, `abs` of constants times unknowns) now takes the numeric path, and a linear-relaxation proof of infeasibility on such a sheet is no longer labelled proven (the sheet stays infeasible, trust local).

## Phase 1 step 7: result contract, independent audit, trust

New: `result.js` (`makeResult`, `toJSON`, `fromJSON`, `ENGINE_VERSION` 2.0.0), `notes.js` (`note(code, text, line)`), `audit/evaluate.js` (tree-walking evaluator with its own function table, imports nothing), `audit/residual.js` (residual of the rules and whole-number constraints at a point, from `audit/evaluate.js` and the model's ASTs), `audit/certify.js` (the only place that assigns `trust`). `solve` now builds the legacy working record as before, then `fin` turns it into a Result v2 (`v`, `status`, `trust`, `certificate`, `x`, `xq`, `E`, `f`, `fq`, `attained`, `resid`, `ranges`, `unique`, `alts`, `roots`, `gap`, `sensitivity`, `conflict`, `diagnostics`, `notes`, `method`, `work`, `nodes`, `runs`, `ms`, plus `proof`, the old explanation text the page still shows). Arrays are plain arrays, notes are `{code, text}`. `build` exposes `defs` (ordered definitions with their ASTs). The public API is now `build, solve, toJSON, fromJSON, version, examples, spec` as in `CONTRACTS.md` 2.6; `linear`, `simplex`, `milp` are no longer exported (the page and the other builders only used `build`, `solve` and `examples`).

Trust: the legacy `proven` and `local` decisions are kept as inputs to `certify` (`completeSearch`, `crossChecked`, `budgetHit`) and the table of `CONTRACTS.md` 3.3 decides the label. Without certificates (phase 3) nothing reaches `exact`; a finished linear search gives `verified`. The page shows `verified` where it showed `proven`, `unproven` where it showed `local`. `checkCertificate` accepts nothing yet, so a certificate cannot raise trust. Residual cap (G3): above `tol.audit`, a `solved` or `optimal` answer is at most `unproven`.

Evidence: the whole seed corpus, 66 of 66, passes through `engineAdapter`, including the five cases the oracle fails (`adv-001`, `adv-002`, `adv-004`, `words-003`, `words-004`). On the golden sheets the new engine equals the oracle on all 71 sheets not meant to change once legacy trust words are mapped (`legacyAsV2`: proven to verified, local to unproven, calc and the like to null, notes by text), including the independent residual bit for bit. Eighteen hand mutations of certify, residual, evaluate, result and solve's trust inputs are each killed. The audit evaluator matches the float back end bit for bit on 4000 random expressions. `fromJSON(toJSON(r))` returns `r` (ms aside, -0 as 0) for 600 random sheets covering solved, optimal, infeasible and unbounded. The Chromium test still passes, with the legacy trust words mapped to the new ones before comparing.

Decisions:
- The residual cap in `CONTRACTS.md` 3.3 ("above `tol.audit`, at most `unproven`") is applied to `solved` and `optimal` only. For `infeasible` the residual of the returned point is the violation itself and is always above tolerance, so a literal reading would make rule 5 unreachable.
- `toJSON(result, sheet)` takes the sheet text as an optional second argument because a Result does not hold its sheet; `fromJSON` returns the Result.
- A `solved` answer after a cut whole-number search is `verified` (its point passes the audit), where the legacy label was `local`.

## Phase 1 step 8: exact derivatives on the numeric path

Done. Gate at this commit: lint ok, unit 192/192, props 10/10, corpus 66/66 (expected-fail 5), golden 74/74, lock ok. `node tools/check.mjs --browser` 4/4 (Playwright reached through an untracked `node_modules` symlink to the global install; `check.mjs` itself still reports SKIPPED, see Needs human 2).

Built earlier: `eval/forward.js`, `eval/reverse.js`, analytic Jacobians and gradients in `lm`, `bfgs`, the augmented Lagrangian and the polish step (`C.d` in `mkC`), with fallback to finite differences when a derivative is missing or not finite.

Found and fixed while judging the numeric answers against independent evidence (the independent audit `audit/residual.js` and `audit/evaluate.js`), not against legacy agreement:

- Wrong `unbounded` for infeasible sheets. A run that drifted without ever reaching a feasible point was labelled `unbounded` (sheet 152 of the random set: `b = 10 b - pi` forces b = pi/9 > 0, the rule needs b < 0). Now a sheet with no feasible point found is `infeasible`; `unbounded` needs a feasible drift. The legacy engine made the same mistake: six of the seven sheets of that kind that I checked by hand were infeasible. No locked sheet reaches that branch.
- BFGS crawl. With exact gradients a constant slope gives y = 0, so H is never updated and every step has length 1: 40 outer times 120 inner iterations moved exactly 4800, and the run was then mislabelled drift (`maximize x` with `x^2 + y^2 <= 1e12` gave `unbounded` where legacy gave `optimal` at 1e6). Legacy only converged through finite-difference noise. `bfgs.js` now (a) lengthens the first step while it keeps paying, (b) rejects any trial point whose gradient is unusable, (c) resets to steepest descent once when the line search collapses.
- Witness check for `unbounded` (`solve.js`). After an objective sheet ends `optimal`, the engine looks for a feasible point whose goal is at least 500, 5e5 and 5e8 times better (coordinate probes first, then LM on the constraints plus a target row), each accepted only if the independent residual is within `tol.audit`. Three witnesses make the answer `unbounded` (trust stays `unproven`). Whole-number sheets are included; their witnesses must pass the integrality rows of the audit. This is a decision of the step owner: the plan documents do not specify how the numeric path decides `unbounded`.
- Finite-difference retry. A start that ends infeasible with exact derivatives is run again with finite differences (`relax` in `solve.js`). Without it `2 * Units ^ z =< a + 100%` with `pi = 1 b ^ .5 + x` was reported infeasible: the exact derivative of `b ^ .5` at b of about 1.9e-30 is 3.6e14, which freezes LM, and legacy found a feasible point.

The four loosened items:

1. Golden comparison with the oracle (`engine-split.test.mjs`): `closeEnough` (status identical, x and f within 1e-6 relative) is applied to the 74 golden sheets only. Spec-backed (TESTS.md 3.4). Kept.
2. The 25% allowance in `tests/props/build.test.mjs`: removed. `P-build` no longer compares numeric sheets for closeness. A new property, `P-solve`, judges 1500 random sheets (3 seeds, 500 each) with the independent audit: the engine may have no more answers whose own point fails the audit than legacy, and no more answers refuted by the other side's audit-feasible point than legacy. Counts on those 1500: unsound 7 engine vs 10 legacy, refuted 3 vs 8. On 2784 numeric sheets (3 seeds, 3000 each): unsound 33 vs 52, refuted 12 vs 61. "Refuted" means: the answer is `optimal` and the other side has a feasible point with a better goal by more than 1e-6 relative, or the answer is `infeasible` and the other side is `solved` or `optimal` with a feasible point.
3. The infeasible to unbounded sheet: investigated (first bullet above). Every other status change on the random numeric sheets was judged by the audit. I checked the first nine optimal to unbounded changes by hand: all nine were the new engine right (a free name that only appears in the goal). After the witness check there are 46 of 2784, each carrying a feasible point that passes the independent audit with a far better goal, which refutes legacy's `optimal`.
4. Corpus differential: compares only the values a case declares as determined (`c.values`). `adv-006` has a flat optimal face (any x from 5000 to 10000), which was the test-design error.

Chromium parity (`tests/browser/legacy-parity.test.mjs`):

- Steps whose result names the augmented Lagrangian or LM are compared with numbers within 1e-6 relative (absolute floor 1e-6), SVG path points within 0.11 (one rounding step of 0.1), and the same skeleton of text. All other steps stay exact. The curve and the residual line (`.plot svg`, `.stat`) are hidden in the screenshots of those steps only, since they are compared in the DOM. Cause: exact derivatives give 10.583333333333334 (the exact optimum, 127/12) where legacy gave 10.583333332832511.
- The pixel limit stays at 64. I tried to restore 8: legacy against a second legacy run differs by 2 to 5 pixels in the editor on three steps (nondeterminism), and legacy against dist or modules differs by up to 43 pixels in a strip at y 22 to 23, x 829 to 991 on the steps after "pick example 3" (not reproduced in isolation) and by 2 pixels at y 73 on the text-only sheets 9 to 13. None of these steps is on the numeric path. This noise predates step 8; its cause is not found.
- Still the earlier mappings of legacy trust words and one removed sheet, unchanged and not re-defended here.

Known limitations of the numeric path (all `unproven`), re-measured after trunk made the baseline path run first (2781 random numeric sheets, three seeds): 2630 end close to legacy; legacy `unbounded` and engine `optimal`: 0 (the two sheets named earlier, `exp(4.5 ^ e)` and `2 / 4.5 / Units`, now agree with legacy); engine `unbounded` where legacy said `optimal`: 41, each with an audit-feasible witness; legacy `unbounded` where the engine says `infeasible`: 20, none of which has a feasible point. Audit judge: engine 34 answers whose own point fails the audit against legacy 52, and 2 answers refuted by the other side's feasible point against 44. All 34 are `unbounded` on whole-number sheets, where the reported point is not integral.

Last green commit before this one: 4b6fb07.

## Phase 1 step 9: the phase 1 gate

Done. `node tools/check.mjs` with `PHASE` 1: lint ok, unit 204/204, props 10/10, corpus 66/66 (warn 0), golden 74/74, parity ok, lock ok, `RESULT=PASS`. `--browser` 4/4.

Changes to the locked tools (old and new sha256):

- `tools/check.mjs`: `2d267c3072f2bded16afa9a032a150b1b5d0643f6f8737020e0eeba2bf2169b7` to `1fe0b837d136d5d431dbfe3cf47c815c660f63379549379543593f92795a5ec5`. Adds `engineGoldenFailures` (the 74 golden sheets against `tests/golden/phase0.json`: exact sheets bit for bit, numeric sheets at `close`, the allowed sheets by their listed facts only, legacy `proven` accepted as `exact` or `verified` below phase 3), `parityFailures` (corpus cases up to the phase and the golden sheets, run through `src/` and through the engine section of `dist` in a `vm`, `ms` excluded, reported as `PARITY <id>`), and Playwright lookup with `createRequire`.
- `tools/mutate.mjs`: `c22111db3091dd609e00a646f0a08f0900b89e438f35d43ca05bd7bef7f4dd3f` to `eb1f96755080b092590c5edf43e95b033ffdb9d694a39dd07ea4c6523acd9131`. The runner now rebuilds `dist` in the throw-away copy. Without it every mutant in `src/` made `dist` stale and was killed by the stale-dist test and by parity, whatever the other tests did.
- `tools/snapshot.mjs`: now locked, `check.mjs` depends on its helpers. New hash `c04e5fd324eca346eb7e8013769c38f91cd959c3870884f3bc973da38a31aa1e`. Trunk then added one line to `v2Normal` (`exact` trust compares as `verified`, since trunk proves linear results exactly); relocked after merging trunk, new hash `703cc68567226eb342c63a16b8aab86754154e0376b0b848b923b46d515c6f45`.
- `tests/mutants.json`: `37517e5f3dc66819f61f5a7bb8ace1921282415f10551d2defa5c3eb0985b570` to `9830517e52f08d208102f1958f5990041252006a9e4c86543241809ccd3a7310`. 111 mutants, all phase 1.

Mutants. The 95 hand mutations of the earlier batteries (`docs/handover/scripts/battery*.sh`) were parsed; six no longer match the source and are dropped. 32 mutants were added for step 8 (derivative rules in `eval/forward.js` and `eval/reverse.js`, the BFGS changes, the numeric status logic in `solve.js`). Each was run against a green baseline through the real runner (unit suite as a first filter, then the full gate for the survivors). A first pass that reported everything killed was invalid: the tools had been edited without a relock, so the gate failed on the lock alone. 105 were killed by the tests that existed; six survived the full gate and were killed by new tests (`bfgs`: a point where no slope can be taken is never the answer, the first step past the limit stops; `diagnostics`: the auto-free note names the first failing rule; `linear-path`: a percentage is divided by 100, and the affine form wins over a disagreeing probe). Ten mutants are not listed, on purpose:

- Equivalent, a second guard does the same job: M072 (`solved && sound`, the cap on `!sound` follows), M079 (the reverse), M087 (`crossChecked` and `completeSearch` come from the same value), M089 (a cut search already has `legacy: 'local'`, so `completeSearch` is false). M078 (the `userTolOverride` cap) cannot be reached while certificates are not accepted; it becomes testable in P3. M067 only memoises. M085: `JSON.stringify` writes `-0` as `0`.
- Needing contrived data: M117, M121 (the witness check with one level, or not cleared when a later level fails, differ only on a sheet where a point 500 times better exists but none 5e5 times better), M120 (taking a worse retry result).

The full `--mutate` run was not repeated end to end after the last test was added (about 55 minutes on one core); the kills above are individual runs, and tests were only added since.

## A1d: heavy whole-number sheets slower than the baseline

Cause, measured with the deterministic work counters of `solve` (not wall time) against the oracle on `det-wholecurve`, `det-chain` and `adv-005`: before the fix the engine needed 1.65, 1.28 and 2.1 times the baseline's work. Two parts:

- The exact-derivative retry in `relax` (after the baseline path failed) ran for every failed start of every branch-and-bound node, and most nodes of a whole-number search are infeasible, so every start failed and was run twice. It is now run only at the root relaxation, from the three failed starts closest to feasible, and stops at the first success. It is kept because it rescues a case the baseline path calls infeasible (`maximize a * x`, `x >= 1`, `x ^ 2 <= 50`, which is unbounded).
- The witness check ran its Levenberg-Marquardt search from three starts with 90 iterations on every `optimal` answer, which doubled the cost of a cheap sheet (`det-chain`). It now runs from the reported point only, with 25 iterations; the coordinate probes come first and are unchanged.

After the fix the work is 1.01, 1.04 and 1.02 times the baseline's; the audit judge counts on 1500 random sheets are unchanged (engine 8 unsound against 10, refuted 1 against 5 or 6). `tests/unit/work.test.mjs` keeps the three sheets within 10% of the baseline's work.

Mutants: M109 and M119 rewritten for the changed code; M122 (retry in the nodes), M125 and M126 (the exact-path guards of the line-search reset and expansion) added, all killed. Not listed: the retry order and the stop at the first success only change the cost on sheets where a retry succeeds, no sheet in the tests separates them. `tests/mutants.json` relocked, `9830517e52f08d208102f1958f5990041252006a9e4c86543241809ccd3a7310` to `099c9ed59cd478ee1d5c6f1caa7d317517e3e122827c2721fd1f595b8ffee730`, 114 mutants.

## A2: the lock list

`tests/mutants.json` now also lists sonnet-3's M10, M11, M13 to M16 (strings from `docs/coordination/sonnet-3.md`, phases 3 and 4 as given there), M8 (the client paints without the sequence check, phase 2, `src/ui/solver-client.js`) and two `certify.js` mutants: M12 (an exact certificate is accepted without checking that it belongs to the result, `agrees` dropped) and M12b (the cap to `verified` for inexact input removed), both phase 3. Each was run against the merged tree and all nine are killed by the unit suite. 123 mutants in all. `tests/mutants.json` relocked, `099c9ed59cd478ee1d5c6f1caa7d317517e3e122827c2721fd1f595b8ffee730` to `ce099556ab0d13aab43fcfbf9a7d3580ab384a4bfcce26e1f5e54f12a6a2df7e`.

## A3: gate lines and the draft's known gaps

Corpus cases for the gaps listed in `draft/HANDOFF.md` of `gpt-6.2-sol-draft` (family `draft`, `tests/corpus/draft.json`, locked with `--lock-new`): `draft-001` a name followed by a bracket is a product (`z = x(y+1)` with x = 3, y = 2 gives 9), `draft-002` a name that appears only on a display line is free and is not reported as solved or 0, `draft-003` a root between 0.1 and 2 (not dyadic ends) solves, `x ^ 2 = 1.5` gives sqrt(1.5) at trust `verified`, `draft-004` the same sheet at phase 5 must reach `enclosed` (plan item 3). The unknown-function gap is already pinned by golden `g7-sqr` (so no separate case: the corpus differential test and the known-failures list only take the `adv` and `words` families). The fourth gap, `sw.js` precaching the split outputs, is not a sheet; it belongs with the sharing and install work.

`draft-004` fails from phase 5 on until phase 5 is wired (board task I5): that is the intended state, not a loosened gate. Gate lines on the merged tree (`sonnet-a` after merging trunk), `node tools/check.mjs --phase N`:

```
phase 0  lint=ok unit=908/908 props=29/29 corpus=66/66 (warn 0, expected-fail 5) golden=74/74 parity=na lock=ok RESULT=PASS
phase 1  lint=ok unit=908/908 props=29/29 corpus=69/69 (warn 0) golden=74/74 parity=ok lock=ok RESULT=PASS
phase 2  lint=ok unit=908/908 props=29/29 corpus=69/69 (warn 0) golden=74/74 parity=ok lock=ok RESULT=PASS
phase 3  lint=ok unit=908/908 props=29/29 corpus=69/69 (warn 0) golden=74/74 parity=ok lock=ok RESULT=PASS
phase 4  lint=ok unit=908/908 props=29/29 corpus=69/69 (warn 0) golden=74/74 parity=ok lock=ok RESULT=PASS
phase 5  lint=ok unit=908/908 props=29/29 corpus=69/70 (warn 0) golden=74/74 parity=ok lock=ok RESULT=FAIL  (CORPUS draft-004 trust verified is below enclosed)
phase 6  lint=ok unit=908/908 props=29/29 corpus=69/70 (warn 0) golden=74/74 parity=ok lock=ok RESULT=FAIL  (the same case)
phase 7  lint=ok unit=908/908 props=29/29 corpus=69/70 (warn 0) golden=74/74 parity=ok lock=ok RESULT=FAIL  (the same case)
```

The comparison with the original app (`docs/coordination/compare.mjs` from the manager branch) on `sonnet-a` before these corpus cases: `COMPARE sheets=140 accepted=121 open=0 new=0 RESULT=PASS`.

## A3: mutation coverage of trunk code, certify.js

60 operator mutants of `src/engine/audit/certify.js` (comparison, logic and return swaps, seeded sample): 36 killed by the existing tests, 24 survived the full unit suite. New `tests/unit/certify-hardening.test.mjs` (whole-number leaf lists, bounds, contradictions, coverage geometry with fabricated leaves, a whole-number point that is fractional or breaks a rule, QP multiplier signs, stationarity, PSD with zero pivots and cross terms, the 1e-9 agreement edge, the exponent limit, a cubic goal) kills 15 of them; they are in `tests/mutants.json` (phase 3, ids `C...`). Not listed, and why: C001 (`default: return false`, unreachable after the kind check), C015 (the error classes `RangeError` and `SyntaxError` cannot be raised by the guarded parsers), C017 and C049 (`shift >= 0` against `> 0` give the same value at 0), C041 (`k.c.n > 0n` against `>= 0n`, zero exponents return earlier), C012, C022, C024, C050 (the box-splitting conditions; every cover that one split rule can prove, the other rule's split proves too). `tests/mutants.json` relocked: `ce099556ab0d13aab43fcfbf9a7d3580ab384a4bfcce26e1f5e54f12a6a2df7e` to `9dd3e7177b90b7c7f96449dfca967b8e377d9185b746210bcebb049a0e24b925`, 138 mutants.

## A3: mutation coverage, exact.js, rational.js, sensitivity.js, infeasible.js

Seeded operator mutants, each run against the relevant tests and then the full unit suite (a 90 second timeout counts a hanging mutant as killed): `exact.js` 60, `rational.js` 45, `sensitivity.js` 44, `infeasible.js` 50. Survivors of the full suite: 16, 11, 6 and 11. Read one by one, they are equivalent: a changed comparison at a zero that returns earlier (`isZero(w)` continue, `n === ZERO` return), a shift of 0 (same value), a `sign` that is only ever 1 or -1, a tie that gives the same value, a read one past the end of an array that does nothing, or a limit boundary that falls back to the same output. For `infeasible.js` the four that are not obviously so (I015 a tie in `roundAway`, I022 `'<'` for `'<='` which only adds a second probe, I024 a zero coefficient adding a line, I042 `||` for `&&` which needs an unbounded probe) need contrived data and are not listed. No mutants added from these four modules. New `tests/unit/exact-redundant.test.mjs`: repeated and contradicting rules still give exact answers.

## A3: mutation coverage, units.js

42 seeded mutants, 11 survived the full suite. `tests/unit/units-hardening.test.mjs` kills U006 (a dimension text that is not a number is refused by name), U034 (an exponent with one non-constant side is refused, not read), U035 and U036 (an unknown unit inside a product is named alone on either side of a conversion); listed in `tests/mutants.json`, phase 3. Equivalent and not listed: U012, U017, U019, U022, U026, U030 (a zero or a shift of 0 gives the same value), U039 (the memo of a unit form; the walk gives the same form). `tests/mutants.json` relocked: `9dd3e7177b90b7c7f96449dfca967b8e377d9185b746210bcebb049a0e24b925` to `4425c414b897bd0c7ae8a59a5014c25e0dd593369c440c37740dabf5dd0ad716`, 142 mutants.

## A3: mutation coverage, num/interval.js

50 seeded mutants, 16 survived the full suite. `tests/unit/interval-hardening.test.mjs` kills N004 and N012 (trigonometric argument exactly at `TRIG_LIMIT` is still computed), N021 (`sqrt` of an interval ending at 0 stays small, not entire), N026 (arcsine takes -1 and 1 as inside the domain); listed, phase 5. Equivalent and not listed: N018, N034 (the `PHASE_EPS` slack hides the equality), N019 (`nextUp(0)` returns earlier), N020 (power 0 returns earlier), N025, N031, N035, N040, N045 (the same value at the tie), N047. N008 and N050 are not equivalent but give a tighter result than the code: `ivPowInt([0, 3], 2)` returns `lo = -5e-324` (outward rounding of an exact 0), so the square of a nonnegative interval is slightly negative and a later `sqrt` of it is flagged as outside its domain. Sound, but looser than needed; the owner of `src/engine/num/interval.js` should decide. No test was added for it because it would fail today. `tests/mutants.json` relocked: `4425c414b897bd0c7ae8a59a5014c25e0dd593369c440c37740dabf5dd0ad716` to `0d1f87d0607ab379697a9719e81635dbb29268f5fcdde2413fdb12fa7af5eb9d`, 146 mutants.

## A3: mutation coverage, classify/convexity.js

33 seeded mutants, 2 survived the full suite. V021 (a base starting exactly at 0 is non-negative) is killed by `tests/unit/convexity-hardening.test.mjs` and listed, phase 5. V016 (`||` for `&&` in the sum rule) is equivalent: every mixed pair with an unknown falls through to `unknown`. The same file also pins that a sum with an unknown part is never convex, on either side and under subtraction. `tests/mutants.json` 147 mutants, relocked: `0d1f87d0607ab379697a9719e81635dbb29268f5fcdde2413fdb12fa7af5eb9d` to `332a8ec7afdf0dac82a2b3883e5e53fe6ae7948c07d93921b9ff5f65adfc6ac1`.

## A3: mutation coverage, qp.js and krawczyk.js

`qp.js` (30 mutants): 4 survived, all equivalent (a zero product added, a tolerance edge, a diagonal that is zero in that branch, a bounded sub-LP that cannot be anything but optimal). `krawczyk.js` (31 mutants): 6 survived the subset, 4 equivalent (K011 the order of disjoint boxes, K017 one more pass after convergence, K027 a group of size 1, K029 an infinite box that cannot be proven either way). `tests/unit/roots-hardening.test.mjs` kills K006 (a centre exactly on either end of the box is valid) and K021 (the merged report of unresolved boxes: group bounds, order, never a dropped box); listed, phase 5. `tests/mutants.json` 149 mutants, relocked: `332a8ec7afdf0dac82a2b3883e5e53fe6ae7948c07d93921b9ff5f65adfc6ac1` to `77ab354f6d49a6304fadbd8053167ab52f600d5d1d2c87fc515323eba4645aaf`.

## A3: mutation coverage, parse/lists.js (new language code)

50 seeded mutants of `src/engine/parse/lists.js`, 20 survived the full suite. `tests/unit/lists-hardening.test.mjs` kills L013 (a set of one value), L015 (a hundred values allowed, a hundred and one refused), L018 (a range of ten thousand allowed, one more refused), L033 (a header and one row make a table); listed, phase 6. **Not separated and not yet shown equivalent** (owner of the language work: either pin each with a sheet or show it cannot change a result): L158 L006, L7 L007, L187 L019, L318 L021, L190 L022, L142 L023, L189 L025, L82 L028, L155 L029, L302 L034, L343 L039, L163 L043, L177 L047, L275 L048, L209 L049, L323 L050. Among them L049 (`hasRelation` counts any operator, not only a relation), L019 and L028 (a name followed by a bracket is taken for an aggregate call), L021 and L050 (statement bookkeeping loops), L039 and L048 (the `ask` statements wrap their guess). `tests/mutants.json` 153 mutants, relocked: `77ab354f6d49a6304fadbd8053167ab52f600d5d1d2c87fc515323eba4645aaf` to `3e7d3fcb93f926b61c9db15fdf46dfb356091510d9022609eb9ed9c66fb90672`.

## A3: mutation coverage, parse/conditions.js

18 seeded mutants, 7 survived the full suite. `tests/unit/conditions-hardening.test.mjs` kills D005 (a condition in the first branch keeps its own `else`), D008, D011 and D016 (brackets and commas inside a branch belong to the branch); listed, phase 6. Equivalent and not listed: D003 and D007 (index 0 cannot hold `else` or `then` after `if`), D017 (one more pass over a missing token reads nothing). `tests/mutants.json` 157 mutants, relocked: `3e7d3fcb93f926b61c9db15fdf46dfb356091510d9022609eb9ed9c66fb90672` to `695dab8c5e4835ee6a304a234f2d5d5671750cda2d1c98d55072cf4cad53ea37`.

## A4: corpus growth

Corpus 69 to 148 (+79 active, +4 for phase 5). New families `qp` 14, `lpd` 5, `inf` 11, `sens` 6, `trap` 4; `lp` +10, `milp` +12, `root` +17 (bounded roots, loan sheets, 4 phase 5 enclosure cases `root-021` to `root-024`), `adv` +4. Expected values come from `tests/reference/vertex.mjs` and `brute.mjs` (generated sheets), `hp.mjs`, or hand derivation in `source`; the oracle agrees on every sheet except where it has no conflict lines or misreads `minimize (`. Date sheets cannot sit in the corpus (the legacy-comparison tests read every corpus sheet and legacy has no dates), so they are in `tests/unit/date-sheets.test.mjs`. The pin in `tests/unit/milp-cert.test.mjs` moved from 16 to 29 whole-number exact sheets; its list of named exceptions is unchanged.

`CHECK phase=1 lint=ok unit=1073/1073 props=29/29 corpus=148/148 (warn 0) golden=74/74 parity=ok lock=ok ratchet=148>=148 RESULT=PASS`

Browser 34/34. Comparison on this head: `COMPARE sheets=227 accepted=179 open=0 new=15`. The 14 `qp-*` lines are badge improvements (baseline `unproven`, build `proven exact`, KKT certificate) on sheets the board has not seen; `ex2 time` (170 to 278 ms) also prints on a clean `origin/trunk` checkout here (167 to 290 ms), so it is this machine.

## Needs human

1. Resolved: the user confirmed, in the notes of `sonnet-1`, that `plan/BUILD-PLAN.md` does not exist and no more files are coming. The step order derived from `PLAN.md` section 4, `CONTRACTS.md` and `TESTS.md` stands. Decisions that `PLAN.md` lists under "Must decide" are made by the builder who owns that item and written in that builder's notes file.
2. Resolved at p1.s9 (see that section). `tools/check.mjs` is locked. Phase 1 needed it extended: golden comparison for the new engine (bit, close and ulp strengths of `TESTS.md` 3.4), bundle parity (`tools/build.mjs` now provides `engineFromDist`), and loading Playwright with `createRequire` (ESM `import('playwright')` ignores the global module path, so `--browser` reports SKIPPED although Playwright is installed). That is a relock at p1.s8: `node tools/check.mjs --relock-tool tools/check.mjs`, old and new hash pasted here.
3. Two seed sheets differ from `plan/TESTS.md` section 5. `nlp-003` and `nlp-006` begin `minimize (`; the legacy parser refuses a goal whose expression starts with a bracket (`(?!\()` in `prep`) and reads the line as a plain value, so the sheet comes back `free`. They are written `minimize 1 * (...)`, same mathematics and same hand answers. The original form is covered by `adv-004`, which fails on the oracle for this reason and must pass from phase 1. If the original text is wanted, the two cases must be edited and re-locked by a human.
4. `words-009` (`5% of price`) has no trust expectation. Its status is `calc`, and `CONTRACTS.md` 3.3 rule 1 gives `calc` no trust, so `verified` could never hold in the new engine.

## Observations (decisions inside the written rules, no human needed unless disputed)

- `check.mjs` hashes four more case fields than `TESTS.md` 3.1 lists: `family`, `valuesWhen`, `noDiagnostics`, `severity`. Without them a case could be weakened (a status that never occurs in `valuesWhen`, `severity` set to `warn`) without touching a locked field.
- `WRONG-PROVEN` is fatal, except for a known legacy failure on the oracle in phase 0, where it is printed as `legacy WRONG-PROVEN <id>`. Otherwise `adv-008`-style cases could never be listed as expected failures.
- `lint` rule L2 allows up to two `performance.now` reads in `src/engine/solve.js`: one stamp before and one after is needed to report `ms`.
- `tests/lib/t.mjs` has one export beyond `TESTS.md` section 2, `count()`; `run()` empties the registry after running. The summary line gains `expected-fail N` while the oracle has known failures.
- Lint adds rule L15: no comments in any code file (user rule). `legacy/index.html` is the only exception; the oracle has none. The one CSS comment in the legacy stylesheet is dropped when the CSS moves in phase 1.
- Inconsistencies in the plan documents: section 4.3 says the P0 seed is 65 cases and later 66 (section 5 lists 66); 15 `words` cases versus 10 listed; `README.md` says 14 next items and the in-app `SPEC` has 15; the 74-sheet count reconciles as 29 fixed plus 45 phrase sheets. Section 5 was followed.
- The legacy parser misreads `minimize (...)` (see 3) and `sqr(x)`, and returns `unbounded`/`proven` for `y <= min(x, 5000)`; the snapshot records all of it. G1 is confirmed on the oracle.

## Next

Phase 2 (see `PLAN.md` section 4): the builder who owns it reads `docs/HANDOVER.md` and the notes in `docs/coordination/`. Open items from phase 1: the known limitations of the numeric path under step 8, and the pixel noise between legacy and `dist` (up to 43 pixels, steps after "pick example 3"), whose cause is not found.
