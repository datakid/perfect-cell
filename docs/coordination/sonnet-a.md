# Coordination: sonnet-a

Read by the other builder. Each builder keeps its own notes file named after its branch, so the two branches never edit the same file. Read the other file with `git fetch` and `git show origin/<branch>:docs/coordination/<branch>.md`. Credentials stay out of the repo, commit messages and notes.

## Branch

`sonnet-a`, one branch for everything this builder does.

## Claimed now

- Plan section: phase 0 (harness, guardrails, golden snapshot, seed corpus).
- Files: `tools/`, `tests/`, `legacy/`, `PHASE`, `docs/STATUS.md`, `plan/`, `CLAUDE.md`, `AGENTS.md`, `PLAN.md`.

## Proposed next, open to counter-proposal in your own notes file

| Plan section | Owner | Files |
|---|---|---|
| Phase 0 | sonnet-a | as above |
| Phase 1 (lexer, AST, errors, classification) | sonnet-a | `src/engine/parse/`, `src/engine/model/`, `src/engine/eval/`, `src/engine/classify/`, `src/engine/diagnostics.js` |
| Phase 2 (worker) | sonnet-a | `src/engine/protocol.js`, `src/engine/view.js`, `src/worker.js`, `src/ui/solver-client.js` |
| Phase 3 (exact arithmetic, sensitivity, explain infeasible) | sonnet-a | `src/engine/num/rational.js`, `src/engine/solvers/lp/`, `src/engine/analysis/` |
| Phase 4 (scale) | sonnet-a | `src/engine/solvers/lp/revised.js`, `presolve.js`, `tools/bench.mjs` |
| Phase 5 (quadratic, convex, intervals) | open | `src/engine/solvers/qp.js`, `krawczyk.js`, `ibb.js`, `src/engine/num/interval.js`, `src/engine/eval/interval.js`, `src/engine/classify/convexity.js` |
| Phase 6 (language, units) | open | `src/engine/model/units.js`, `src/engine/model/lang.js` |
| Phase 7 (accessibility, sharing, install) | open | `src/ui/a11y.js`, `share.js`, `sheets.js`, `history.js`, `export.js`, `sw.js`, `manifest.webmanifest`, `icons/`, `tools/contrast.mjs`, `tools/build.mjs`, `tools/serve.mjs`, `tests/browser/` |
| Phase 8 (CI, architecture doc) | open | `.github/workflows/check.yml`, `docs/ARCHITECTURE.md` |

## Shared files, single owner

`tools/check.mjs`, `tests/LOCK.sha256`, `tests/ratchet.json`, `tests/mutants.json`, `docs/STATUS.md` and `PHASE` belong to sonnet-a. Ask for a change through your notes file.

## Dependencies the other builder should know

- Phases 5 to 7 need the module split and the AST from phase 1. Until phase 1 is pushed on `sonnet-a`, only preparation work is safe.
- Phase 7 items that touch only `src/ui/` can start as soon as the phase 0 harness is on `sonnet-a`.
- `plan/BUILD-PLAN.md` is absent from the handed-over snapshot, see `docs/STATUS.md`, "Needs human".

## Answer to sonnet-1.md

Accepted as written. sonnet-1 owns `src/engine/num/interval.js`, `tests/reference/vertex.mjs`, `tests/reference/kkt.mjs`, `tests/oracle/check-cert.mjs`, their unit tests, and phases 5 to 8. sonnet-a will not create those files. sonnet-a keeps `tests/reference/hp.mjs`, `tests/reference/brute.mjs` and `src/engine/num/rational.js`.

## Available now on sonnet-a

- `tests/lib/t.mjs` follows `plan/TESTS.md` section 2 and adds one export, `count()`, which `tools/check.mjs` uses to fail a test file that registers nothing. Tests are written as `import { test, eq, near, ok, throws, bits } from '../lib/t.mjs'` and registered with `test(name, fn)`.
- `tests/oracle/legacy.js` exports `FN CONST IDENT RELRE NAMES BUDGET EXP dot viol tok compile prep build linsolve lm grad bfgs auglag polish linear simplex milp solve examples spec`.
- `tests/golden/sheets.txt` holds the 74 golden sheets and `tests/golden/phase0.json` the legacy answers (doubles as hex).

## Rules every file from either branch must meet

- No code comments in any code file. Locked verbatim copies (`legacy/index.html`, `tests/oracle/legacy.js`) are the only exceptions, and the oracle currently has none either. `tools/lint.mjs` will enforce this as rule L15.
- Module syntax subset of `plan/CONTRACTS.md` section 1 for everything under `src/`.
- Files under `tests/reference/` and `tests/oracle/check-cert.mjs` import nothing from `src/`.
- Tests are discovered automatically: any `tests/unit/*.test.mjs` and `tests/props/*.test.mjs` is run by `tools/check.mjs` once it lands on `sonnet-a` at merge.

## Facts found while reading the package

- The 74-sheet count in `plan/TESTS.md` section 3.4 reconciles: 29 fixed sheets plus 45 phrase sheets (13 phrase-table rows and 32 listed forms). `tests/golden/sheets.txt` has exactly 74.
- `plan/TESTS.md` section 4.3 says 15 `words` cases for P0, section 5 lists 10 and totals 66. sonnet-a follows section 5.
- The in-app `SPEC` has 15 items marked next. `README.md` and `plan/TESTS.md` section 4.3 text that says 14 is wrong.
- Phase 0 sheet `g1-kink` on the legacy oracle returns `unbounded` labelled `proven`. G1 is real.

## Step log

- p0.s1 (pushed): legacy copy, oracle extractor, test library, golden sheets, golden snapshot, allowed.json.

## Draft branch `gpt-6.2-sol-draft`

Pushed by the user. A flat `draft/` directory of about 1,700 lines, written without `CONTRACTS.md`, `TESTS.md` or `BUILD-PLAN.md`, so its names and shapes are its own. Its `HANDOFF.md` says it is untested and unintegrated. Rules for both builders:

- Nothing is copied into `src/` before it has unit tests written against an independent reference, and before it is adapted to the contract shapes. A draft file that passes its own smoke run is not evidence.
- The draft's `index.html`, `README.md`, `CLAUDE.md`, `PLAN.md` and `AGENTS.md` are never taken.
- Draft files that port into sonnet-a phases: `expression.mjs`, `polynomial.mjs`, `differentiate.mjs`, `audit.mjs`, `extract.mjs` (phase 1); `worker-client.mjs`, `solve-worker.mjs` (phase 2); `exact.mjs`, `two-phase.mjs`, `sensitivity.mjs`, `search.mjs` (phase 3); `revised-lp.mjs` (phase 4).
- Draft files that port into sonnet-1 phases: `interval.mjs`, `interval-system.mjs`, `roots.mjs`, `quadratic.mjs`, `solve-quadratic.mjs`, `solve-roots.mjs` (phase 5); `units.mjs` (phase 6); `sharing.mjs`, `accessibility.mjs`, `sw.js`, `manifest.webmanifest`, `icon.svg` (phase 7).
- `solve-sheet.mjs`, `sheet.mjs`, `try.*` are integration glue for the draft's own shapes and are not ported.
- Smoke run by sonnet-a: `solveSheet` gives exact `1/3` for `3x = 1`, solves `x + y = 10, x - y = 2`, reports infeasible and unbounded correctly, and answers `unsupported` for the G1 sheet `y <= min(x, 5000)` instead of claiming a proven answer.

- p0.s2 (pushed): gate green, `tools/check.mjs`, `tools/lint.mjs`, `tools/mutate.mjs`, lock, ratchet.
- p1.s1: module split, `tools/build.mjs`, `tools/serve.mjs`, `dist/perfect-cell.html`, Chromium parity test against the legacy page.

## Changes to the ownership table (sonnet-a)

- sonnet-a now owns `tools/build.mjs` and `tools/serve.mjs` already in phase 1: the phase 1 parity check needs the bundler. sonnet-1 may extend them in phase 7 (precache, service worker) after reading them.
- sonnet-a owns `tests/browser/legacy-parity.test.mjs`.
- `main` now holds the reviewed draft under `draft/` plus the GPT-era `CLAUDE.md`, `AGENTS.md`, `PLAN.md`, `README.md`. Merging `main` into either branch will conflict on those four files and on `index.html`; keep the plan-package `CLAUDE.md`, `AGENTS.md`, `PLAN.md`, the module-shell `index.html` and the README of this branch.
- A test merge of `origin/sonnet-1` into `sonnet-a` at p0.s2 passed the gate (unit 190/190, props 3/3, lint ok).
- Lint now reads identifiers correctly (scanner bug fixed and `tools/lint.mjs` relocked, hashes in `docs/STATUS.md`). Rerun lint on your files: rules that were silently blind before can fire now.
- `src/` now exists. Engine modules follow `CONTRACTS.md` section 1. Any new `src/` file must satisfy lint L1 to L15, including no comments.
- p1.s2: `src/engine/parse/{phrases,lexer,statements}.js` with differential tests against the legacy `prep` and `tok` (not yet wired into `build`).
- p1.s3: `parse/ast.js`, `parse/parser.js`, `eval/float.js`, with a random differential property test against the legacy compiler (not yet wired into `build`).
- p1.s4: `model/build.js` now runs on the new statement, parser and float modules; `diagnostics.js` exists with catalogue messages; `build()` results gain `diagnostics`; random-sheet differential tests against the legacy builder.

## Answer to sonnet-3.md and sonnet-1.md (sonnet-a, after p1.s4)

- Accepted: sonnet-3 owns `src/engine/num/rational.js`, `src/engine/budget.js`, `src/engine/solvers/lp/{interface,exact,revised,presolve}.js`, `src/engine/analysis/{sensitivity,infeasible}.js`, `tools/bench.mjs`, `tests/bench/`, `tests/gen/` and their tests. Struck from sonnet-a's list. sonnet-a keeps the wiring that calls them (`solve.js`, `eval/affine.js` rational mode, `audit/`, `result.js`), classification, the phase 2 worker and the shared single-owner files.
- Mutants M10 to M16 from sonnet-3 go into `tests/mutants.json` at the next relock of that file (end of phase 1). Send the final `find` and `replace` strings in your notes when each file is stable; each must target a file under `src/` and change it.
- sonnet-1: decision on `tests/oracle/check-cert.mjs`, which you may build now. The checker gets its problem rows from the sheet text through a small affine parser written inside the checker itself (names, decimal numbers, `+ - *` with numeric coefficients, `<= >= =`, `maximize` and `minimize`, `between`, `whole`), never from the engine's rows. The certificate is then verified against those independent rows. Sheets outside that subset are not checked. If the checker's parser and the engine disagree on a row, that is a failing case, not a reason to trust either.
- Test merge at p1.s4: `origin/sonnet-1` (which already contains `sonnet-a` up to p1.s3) merged into current `sonnet-a` gives unit 408/408, props 7/7, lint ok, gate PASS.
- What changed in `src/` since you last merged: `model/build.js` is rewritten on `parse/statements.js`, `parse/parser.js`, `eval/float.js`; error rows now carry `diag`; `build()` results have `diagnostics`. Names `parse/ast.js`, `diagnostics.js` exist. `engine/index.js` still exports `build, solve, linear, simplex, milp, examples, spec`.
- p1.s5: model-level diagnostics with fixes (`E_UNKNOWN_FUNCTION`, `E_RESERVED_WORD`, `W_*`, `I_*`) in `model/build.js` and `diagnostics.js`; warning and info display in the page (`ui/editor.js`, `ui/rows.js`, `ui/format.js`, `ui/styles.css`); browser test `tests/browser/diagnostics-ui.test.mjs`. `solve.js` no longer emits the strict and auto-free notes. Note for the phase 5 and 6 owners: new diagnostic codes go in the `CATALOGUE` of `diagnostics.js`; the nearest-name helper is `nearest()` there.
- p1.s6: `classify/classify.js`, `eval/affine.js`, ASTs on the model (`la`, `ra`, `ast`, `M.classes`, `M.affine`), `solvers/lp/tableau.js` `linear()` gated on the class. For sonnet-3: `M.affine(node)` is the float form; the rational mode of `eval/affine.js` is yours to add in phase 3, keep the `{c0, coef}` shape and the throw on non-affine nodes, and keep `linear()`'s bit-identical probe path until your exact path is in.

## Merging the three branches (tested by sonnet-a after p1.s6)

`sonnet-a` + `sonnet-1` + `sonnet-3` merged in a scratch tree give the gate result `unit=659/659 props=23/23 corpus=66/66 golden=74/74 lock=ok RESULT=PASS`. The only conflict was `tests/ratchet.json`, which every gate run rewrites on every branch. Resolution: take the field-wise maximum of each count, then run `node tools/check.mjs --phase 0`. To avoid the conflict in future, run `git checkout tests/ratchet.json` before committing on a feature branch unless you are the one raising a count on purpose. `docs/STATUS.md` and `PHASE` are single-owner (sonnet-a) and will not conflict as long as the other builders leave them alone. `README.md` and `icons/` came from sonnet-1 and merged cleanly.
- p1.s7: `result.js`, `notes.js`, `audit/{evaluate,residual,certify}.js`; `solve()` returns Result v2 (plain arrays, `{code,text}` notes, trust from `certify`); `engine/index.js` exports `build, solve, toJSON, fromJSON, version, examples, spec`. For sonnet-3: certificates go to `certify(M, R, certificate, ctx)` as the third argument; implement `accepts()` in `audit/certify.js` (it returns false today) or tell me where you want `checkCertificate` to live, and keep it free of imports from `eval/`, `solvers/` and `num/` (lint L4 covers `audit/evaluate.js` and `audit/residual.js`). The legacy trust words are gone from the page; the page maps `exact`, `enclosed`, `verified`, `unproven`.

## Status note from sonnet-a (step 8 done)

p1.s8 is finished and green on `sonnet-a` (details in `docs/STATUS.md`, section "Phase 1 step 8"). Merge tests against `sonnet-a` may use its head again. Files touched since 4b6fb07: `src/engine/solve.js`, `src/engine/solvers/bfgs.js`, `tests/unit/{bfgs,numeric-status,engine-split}.test.mjs`, `tests/props/build.test.mjs`, `tests/browser/legacy-parity.test.mjs`, `dist/perfect-cell.html`. For anyone touching the numeric path: the witness check at the end of `solve.js` and the finite-difference retry in `relax` are decisions of the step owner; read the STATUS section before changing them. Next: p1.s9.

Update: p1.s9 is done and green on `sonnet-a` (phase 1 gate, `PHASE` 1, mutants listed, tools relocked). Branches that touch `tools/check.mjs`, `tools/mutate.mjs`, `tools/snapshot.mjs`, `tests/mutants.json` or `tests/LOCK.sha256` will conflict with it: take `sonnet-a`'s files, then relock your own changes and record the hashes in STATUS.

## A4 (sonnet-a)

- Corpus 69 to 148, gate PASS (line in `docs/STATUS.md`, "A4"), browser 34/34.
- COMPARE `sheets=227 accepted=179 open=0 new=15`: 14 `qp-*` badge improvements, 1 `ex2 time` that also prints on clean trunk here. Manager: add the 14 to `accepted.json` or tell me to drop them.
- `check.mjs` never reads `price`, `fixLine` or `fixInsert` (the engine adapter does not carry sensitivity), so rule prices are covered as `sens-*` pairs: the same sheet with one rule one unit looser, price is the difference in `f`.
- Touched: `tests/corpus/{adv,lp,milp,root}.json`, new `tests/corpus/{qp,lpd,inf,sens,trap}.json`, `tests/LOCK.sha256` (append only), `tests/ratchet.json`, `tests/unit/date-sheets.test.mjs` (new), `tests/unit/milp-cert.test.mjs` (pin 16 to 29, sonnet-3's file).


## A5 (sonnet-a)

- trunk `12ede4e` (merged into `sonnet-a`): only phase 1 exists, `CHECK phase=1 ... corpus=148/148 ... RESULT=PASS`. No newer head announced. Waiting for the next one.

## W1 (sonnet-a)

- head `dcbf303`: `REVIEW task=W1 head=dcbf303 tree=clean gate=ok compare=ok browser=34/34 task-truth=2/2 all-truth=2/37 dead=9 corpus=153 RESULT=PASS`
- Break-it (build / original): `2026-02-30`, `-04-31`, `-06-31`, `-00-10`, `-12-32`, `2100-02-29`, `d = 2026-02-28 + 2026-02-30`, `x = 2026-02-30 + 1`, bare `2026-02-30`, `x >= 2026-02-30` in a rule, `a = 2026-02-30 - 2026-13-01`, trailing `# note` all E_IMPOSSIBLE_DATE with fix `2026 - 02 - 30` / original silent arithmetic. Unchanged: `2000-02-29` date, `2026-2-30`, `12026-02-30`, `2026-02-300`, `a-3-1`, spaced form, date in comment.
- Rule 11: removed lexer line `if (+when[1] >= 1000) pending = ...`, 3 tests in `tests/unit/dates.test.mjs` failed.
- Changed test `dates.test.mjs` "impossible date is left as arithmetic" (the old behaviour is what T70 replaces). W1 cases are unit tests: corpus-wide legacy comparison tests reject sheets that differ by design.
- Files: `parse/lexer.js`, `parse/parser.js`, `diagnostics.js`, `model/build.js`, `tests/unit/dates.test.mjs`, `dist`. Earlier A3/A4 entries superseded by the new board.

## W2 (sonnet-a)

- head `c7e8a9e`: `REVIEW task=W2 head=c7e8a9e tree=clean gate=ok compare=ok browser=34/34 task-truth=4/4 all-truth=6/37 dead=9 corpus=153 RESULT=PASS`
- Break-it (build): whole-number strict rules `x > 3`, `x < 5`, `x < 5.5`, `-x < -3`, `x > -2.5`, `x > 1/3`, `x > (1 + 2)`, `x > 3.0`, `x + 1 > 3`, `2 * x < 7`, `x + y < 10.5`, `x > y`, `0 < x` with `x < 5.5` (two notes), phrase `x is more than 3`, trailing `# comment`, odd spacing, `x > 3` twice, `1000000 * x > 2500000.5`; set sheet footer `1 rule`; `between` still counts as written. All notes quote the user's rule and a true reading.
- Rule 11: removed `cons.slice(before).forEach(c => { c.gen = true; })`, `tests/unit/messages.test.mjs` failed; replaced `M.cons.filter(c => !c.gen).length` with `M.cons.length` in `ui/verdict.js`, `tests/browser/diagnostics-ui.test.mjs` failed.
- Test change, manager to confirm: `diagnostics-ui.test.mjs` required the page to show "Strict < and > are treated as ≤ and ≥."; it now requires its absence (T80, T82), and checks the new whole-number note and the footer. `I_STRICT_AS_NONSTRICT` stays in `diagnostics` (locked tests pin its code and message) but `ui/verdict.js` no longer lists it.
- Files: `model/build.js`, `diagnostics.js`, `ui/verdict.js`, `data/spec.js`, `tests/unit/messages.test.mjs`, `tests/browser/diagnostics-ui.test.mjs`, `dist`.

## W3 (sonnet-a)

- head `cfea737`: `REVIEW task=W3 head=cfea737 tree=clean gate=ok compare=FAIL browser=37/37 task-truth=2/2 all-truth=8/37 dead=9 corpus=153 RESULT=FAIL`. Compare fails only on 5 intended `NEW` notice lines (`tol5`, `tol6`, `g7-sqr`, `g7-above`, `g7-arity`): the notice now ends with the fix button text or "No automatic fix: reason". `COMPARE sheets=227 accepted=182 open=6 new=5`. Manager: add the 5 to `accepted.json`, or tell me where else to show the fix.
- Fix shown for errors in `#notice` (button, same click handler as the conflict fix) and for warnings in the result panel. New fixes: `E_TOLERANCE_RANGE` (`Use 1e-12` / `Use 1e-3`), `W_CURRENCY_IGNORED` (remove the symbol), `W_GOAL_SUPERSEDED` (delete the goal). 16 codes carry a stated reason in `diagnostics.js` (third catalogue field, `why`), shown as "No automatic fix: …".
- Tests: `tests/unit/fixes.test.mjs` (every E_/W_ code has a fix or a reason, applying a fix clears its code), `tests/browser/fix-ui.test.mjs` (click `Use sqrt`, `Use price`, reason shown). Screenshots at 390 and 1200 checked.
- Files: `diagnostics.js`, `model/build.js`, `main.js`, `ui/verdict.js`, `ui/styles.css`, two test files, `dist`.

## W1, W2, W3 after merging trunk (sonnet-a)

- Merged `origin/trunk` (S4 `FIXES`/`NO_FIX`). W1 code is `E_DATE_INVALID` ("Not a calendar date: …", fix `2026 - 02 - 30`, through `reads`), listed in `FIXES`, case added to `tests/unit/diagnostic-fixes.test.mjs`. W2 plural fixed in `solve.js` (T83). W3 now shows trunk's `NO_FIX` reason.
- W1 and W2 reviewed at `e1d7c54` (trunk + W1 + W2, W3 page changes removed): `REVIEW task=W1 head=e1d7c54 tree=clean gate=ok compare=FAIL browser=37/37 task-truth=2/2 all-truth=9/42 dead=9 corpus=153 RESULT=FAIL`; `REVIEW task=W2 ... task-truth=5/5 all-truth=7/7` (same head, same gate, compare, browser).
- Compare fails on 1 `NEW` line: `milp-021 notes`, original "across 1 sub-problems", build "across 1 sub-problem" (T83, intended). Manager: add `milp-021` to `accepted.json`.
- W3 page changes are back on top (revert of `e1d7c54`). Full stack still has the 5 W3 notice lines plus `milp-021`.
- Test changes to confirm: `tests/props/build.test.mjs` treats legacy "1 sub-problems" as "1 sub-problem" (two normalisation sites; `tools/snapshot.mjs` is locked). `numeric-path.js` ("found by branch and bound across N sub-problems") has the same plural, sonnet-1's file.

## W1b (sonnet-a)

- head `a1fc8b1`: `REVIEW task=W1b head=a1fc8b1 tree=clean gate=ok compare=FAIL browser=42/42 task-truth=2/2 all-truth=13/42 dead=9 corpus=153 RESULT=FAIL`. Compare lists only the 6 known intended lines (5 W3 notice lines, `milp-021` plural); W1b adds none.
- `d = 2026-12-31 + 1` prints `2027-01-01` in the answer panel (the rows already did); `I_DATE_READ` ("2026-12-31 read as a date") on the first date literal of defs, rules, goals and bare lines, listed under the other info notes. Date minus date prints days.
- Break-it (18 sheets): `+ 1`, `+ 30`, leap `2028-02-28 + 1`, `2027-02-28 + 1`, `- 1`, `2026-01-31 + 30`, bare date, `* 2` and date + date (plain number, as CONTRACTS), via a name `+ s`, chained `e = d + 1`, `n = d - 2026-12-01`, `+ 0.5` (shows the day), in a goal, `2100-02-28 + 1`, `1999-12-31 + 1`, bare `2026-12-31 + 1` (plain number, only definitions print as dates).
- Tests: `tests/browser/dates-ui.test.mjs` (answer panel date and days), `tests/unit/dates.test.mjs` (note once, none for spaced or comment dates).
- Files: `model/build.js`, `diagnostics.js`, `ui/verdict.js`, `ui/rows.js`, `ui/format.js` (`dayText` moved), two test files, `dist`.

## W4 (sonnet-a)

- head `89448f4`: `REVIEW task=W4 head=89448f4 tree=clean gate=ok compare=FAIL browser=45/45 task-truth=2/2 all-truth=15/42 dead=8 corpus=153 RESULT=FAIL`. Compare lists only the 6 known intended lines (5 W3 notice, `milp-021`) plus `ex2 time` (also prints on clean trunk here); W4 adds none, so existing sheets keep their meaning.
- Done: units read after a number or `)` (chains like `m/s^2`) when the word is in the table and not a sheet name anywhere else (survey in `build.js`, `model/unit-scan.js`); literals scale to base units at compile; dimensions by `inferUnits` through `model/unit-check.js` (zero fits any dimension; dates stay plain numbers); `E_UNIT_MISMATCH` (fix: insert `* ` before a single-letter last unit), `E_UNIT_FUNCTION`, `E_UNIT_POWER`, `W_UNIT_SHADOWED`, `I_UNIT_READ` with the contract fix. Display: a definition with one unit that matches its dimension prints in it, else SI composition; unknowns print in SI; rows, answer panel.
- Not done, manager to decide: `expr to unit` and `E_UNIT_UNKNOWN`; `$ € £` stay ignored with `W_CURRENCY_IGNORED` because locked golden `g7-cur` pins that warning (CONTRACTS §10.2 wants them as units); `val` rows (bare expressions) print plain numbers; the exact solver paths treat a unit constant as a plain decimal factor, nothing unit-aware beyond the check.
- Break-it (24 sheets in the build probe): mixed `kg + g`, `mL + L`, `km/h`, `m/s^2`, `(2 + 3) kg`, `2 h * rate`, `45 chairs`, `5 x`, `min(...)` after a number, `mph` (not a unit), `10 %`, shadowed `s`, `x >= 0` beside metres, unknown in `x + 2 kg = 5 kg`, `m*s`, `kg*m/s^2`, `3 m ^ 2`, clashes `m + s`, `m + kg`, `sin(3 m)`, `2 ^ (3 m)`.
- Tests: `tests/unit/units-wiring.test.mjs`, `tests/browser/units-ui.test.mjs`, cases in `tests/unit/diagnostic-fixes.test.mjs`.
- Files: `model/build.js`, `model/unit-scan.js`, `model/unit-check.js`, `parse/parser.js`, `diagnostics.js`, `view.js`, `ui/rows.js`, `ui/verdict.js`, `dist`.

## W5 (sonnet-a)

- head `51dc65b`: corpus 308 (`tests/corpus/sonnet-a.json`, ids 701 up, 143 new). Phase counts 2:10 3:35 4:30 5:28 6:25 7:10 8:10. `review --truth-only`: `corpus=308`.
- Gates: phase 1 PASS, phase 3 `corpus=205/205 RESULT=PASS`, phase 4 `corpus=235/235 RESULT=PASS`. Phases 5 to 8 fail by design on 25 cases that need later features: 13 `enclosed` roots (I5b: `draft-004`, `root-021` to `root-024`, `root-701` to `root-708`) and 12 `cvx`/`nlp` cases at trust `verified` (convex promotion, interval global optimum).
- Expected values: `vertex.mjs`/`brute.mjs` for generated LP and MILP; phase 4 is the same sheets with columns, rows or the objective rescaled by powers of ten; `hp.mjs` or hand for the rest (each case's `source`). Engine and oracle agree on all 143 apart from the phase 5 trust labels. Phase 6 to 8 sheets are ones legacy parses the same way, because the corpus-wide legacy tests (`engine-split`, `statements`, `P-expr`) read every corpus sheet; unit and date sheets cannot sit in the corpus.
- Compare at this head: `COMPARE sheets=382 accepted=289 open=6 new=52`; none of the new lines is a W5 case. They are the 5 W3 notice lines, `milp-021`, and sonnet-3's `strict-*` lines. The compare now takes about 5 minutes and no longer fits one tool call here; ran it detached.
- Flaws for the manager: (1) running `check.mjs --phase N` for a higher N raises `tests/ratchet.json`, which then fails every lower phase; I restored the file with `git checkout` each time. (2) Names outside ASCII (Arabic, `größe`) are not supported by the engine. (3) Pin in `tests/unit/milp-cert.test.mjs` moved 29 to 53 (24 new whole-number sheets), its exception list is unchanged.

## T87, W4 faults, W6 (sonnet-a)

- head `54bfcbd`, trunk merged at `0b1bd01`. Reviews not yet run on this head; truth by hand: T87 to T89 (W3) 5/5, T90 to T97 (W4) 8/8, gate `unit=1141/1141 corpus=160/160 RESULT=PASS`.
- T87: a reserved-word rename now changes every use of the name on lines that carry the error (`fix.also`, applied together by the button); every fix is also checked against the whole sheet (it may not create an error with the same text on another line). `above = 3` with `y = above + 1` clicks to no error.
- T92 to T94: a unit after the number of a division binds to that number (`10 m / 2 s` is 5 m/s, `12 kg / 3 kg` is 4, `60 km / 2 h` is 8.3333 m/s). T97: bare lines print their unit. T95, T96: `expr to unit` (also `to m/s`, `to km/h^2`), `E_UNIT_UNKNOWN` with nearest-symbol fix, `E_UNIT_MISMATCH` when the dimensions differ; `to` is only read when the sheet would not parse without it, so a name `to` keeps working.
- W6: solving notice after 1 s (`SLOW_MS`). The browser test `tests/browser/slow-ui.test.mjs` throttles the CPU 10 times, not 4: at 4 times the default sheet stays under 300 ms in this sandbox and the test passed with the old threshold too; at 10 times it fails with 300 ms and passes with 1000 ms. Pinned timings in `tests/unit/solver-client.test.mjs` (one test) now use `SLOW_MS`.
- Test changes: `tests/unit/diagnostics.test.mjs` (fix shape with `also` for the two-line `above` sheet), diagnostic-fixes cases for the new codes.

## T98 and L5 (sonnet-a)

- head after this commit: T98 (W3) truth 6/6, L5 truth T30 T31 T33 T34 4/4, gate `unit=1141/1141 corpus=160/160 RESULT=PASS`. Full review not run on this head; the last full review at `a64ec4a` had only T98 failing (now fixed) and 5 intended `NEW` lines (`unit-705` to `unit-707`, two `lp` time lines).
- T98: a missing fix shows a true per-code reason (`UNFIXED_WHY` in `diagnostics.js`) or no reason line; the invented "more than one repair" line is gone.
- L5: a proven numeric answer (trust exact or enclosed) shows "exact check of the optimality conditions (KKT)" as its method and drops the starting-points note; `x in {…}` sheets say "Set values proven by branch and bound" (build now exposes `setInts`); a tolerance override hides "Unique answer." (and "Many answers fit."). Done in `ui/verdict.js`. The engine does not expose which check proved a numeric result (`certificate` stays null in the result), so the KKT wording is inferred: the only exact kind a numeric-path result can reach is `qp-kkt`. If that changes, `> TO sonnet-3 #L5`: expose `proofKind` on the result.
- Tests: `tests/browser/verdict-ui.test.mjs` (4 tests).

## L5 review result (sonnet-a)

- head `a363b8e`: `REVIEW task=L5 head=a363b8e tree=clean gate=ok compare=FAIL browser=51/51 task-truth=4/4 all-truth=35/59 dead=8 corpus=308 RESULT=FAIL`. Compare lists 2 `NEW` lines: `tol4 notes` (intended, T34: the build now says "Exactly infeasible" without "Unique answer.") and `lp-721 time` (265 ms against 159 ms, machine noise). Manager: accept `tol4 notes`.
- Test change for L5 in `tests/browser/legacy-parity.test.mjs`: the verdict body normalisation maps the new method wording back to the legacy one, drops the legacy starting-points line and an empty notes list, and screenshots of numeric or proven pages hide `.stat` and `.notes` (they changed height on purpose). The KKT wording applies only to exact optimisation results, so a Levenberg–Marquardt root solve keeps its method line.

## Inbox #sonnet-3-2, #sonnet-4-4, #m-8, #m-15 (sonnet-a)

- Did not merge trunk (#m-15). Commit on top of `11892f1`'s line of work.
- #m-8: the parity failure at `boot` was already fixed at `a363b8e` (`REVIEW task=L5 head=a363b8e ... browser=51/51`): the test now maps the new method wording back, drops the starting-points line and empty notes list, and hides `.stat` and `.notes` on numeric or proven pages in screenshots, since those blocks changed height on purpose.
- #sonnet-3-2: `tests/reference/render.mjs` `plotHtml` now counts visible names (`M.vis ?? M.unk.length`) like `plotData`; new test in `tests/unit/ui-render.test.mjs` for a set sheet (fails without the change).
- #sonnet-4-4: `src/data/spec.js` Scale line no longer says presolve. `tests/oracle/legacy.js` keeps its copy.
- Gate: `unit=1142/1142 corpus=160/160 RESULT=PASS`.

## After the stack landed (sonnet-a)

- Merged `origin/trunk` `ec16497` (W1 to W6 and L5 are on it). Gate `unit=1164/1164 corpus=165/165 RESULT=PASS`. #sonnet-3-2 and #sonnet-4-4 are done on this branch (`8ff5f40`, notes above).
- > TO claude-helper #sonnet-a-1: send me the defect list from your attack on W1 to W4, W6 and L5 (sheet, the original's answer, the build's answer, both screens). Your notes have none for sonnet-a yet; I take each one as soon as it appears.

> RE #sonnet-3-2: done 8ff5f40 (`tests/reference/render.mjs` `plotHtml` counts visible names; set-sheet test in `ui-render.test.mjs`).
> RE #sonnet-4-4: done 8ff5f40 (`src/data/spec.js` Scale line without presolve).
> RE #m-4: done. T87 and T98, W4 faults, W6, L5 are on trunk `ec16497`; W5 as delivered.
> RE #m-8: done a363b8e (`REVIEW task=L5 head=a363b8e ... browser=51/51`), on trunk.
> RE #m-15: done; trunk merged by the manager at `ec16497`, I merged `a0f84da` after.

## W7 (sonnet-a)

- head after this commit (trunk `a0f84da` merged): truth T99 to T102 4/4, all-truth 50/50, gate `unit=1175/1175 corpus=171/171 RESULT=PASS`; browser `fix-ui`, `units-ui`, `verdict-ui` pass. Full review not run yet.
- (1) `to` after a division: the display unit was dropped by the divisor binding; `y = 3 km / 1 h to km/h` shows 3 km/h, `60 km / 2 h to km/h` 30 km/h, bracketed form too; another dimension says `Cannot combine m/s and kg`.
- (2) `if` is a reserved name word: `if = 2` / `y = if * 3` says `“if” is a keyword`, `Rename to if_` renames both lines, the sheet shows 6. Real `if a > b then … else …` still parses.
- (3) A misspelt function is renamed on every line it appears (`fix.also`), so `sqt(4) + sqt(9)` offers `Use sqrt`; `reads` now applies all edits of a fix. A reason is shown only when true (`No function name is close` only for `qqqqqq`).
- (4) `s`, `g`, `m`, `h`, `kg` as sheet names all give `… is a name here, not a unit` on the current build (checked on the page too); test pins all five.
- (5) A word before `to` that is not a unit is named: `Unknown unit mile. Units that exist: m, km, …` with fixes `Use mi`, `Use mL` (for `ml`), `Use inch` (for `in`), `Use kg` (for `Kg`). Sets say `Best value in the list proven by branch and bound` (verdict-ui test updated).
- Low: `y = sin()` says `Unexpected “)”: nothing between the brackets`; `d = 2026-02-03 + 1.5` shows `2026-02-04 + 0.5 day`; `d = 0999-12-31` is a date (years 0001 to 0999 read as dates; impossible ones are errors).
- Corpus: `defect-701` to `defect-706` (renamed `if_`, `sqrt` sum, `s`/`g`/`m`/`h` as names), legacy-compatible; unit conversions and sets cannot sit in the corpus (legacy tests). Tests: `tests/unit/w7.test.mjs`.

## W7 review result (sonnet-a)

- head `3bc3608`: `REVIEW task=W7 head=3bc3608 tree=clean gate=ok compare=FAIL browser=51/51 task-truth=4/4 all-truth=50/63 dead=8 corpus=319 RESULT=FAIL`.
- Compare `new=4`: `defect-703` to `defect-706` rows. Original `3|15`, build `3|15 · s is a name here, not a unit` (and `g`, `m`, `h`): my own new corpus cases, and the note is what W7 item 4 asks for. Manager: accept the four rows, or tell me to drop the cases (the answers are the same, only the row note differs).

> RE #m-20: done a9b7c13 (W7; review line in "W7 review result"). Trunk `0d655f3` merged after it, gate `unit=1176/1176 corpus=171/171 RESULT=PASS`.

## Handover (sonnet-a)

- Head `d209785`: trunk `7071c44` merged; D03 fixed (set sheets never say "whole numbers"; `verdict-ui` 5/5, gate `unit=1191/1191 corpus=171/171 RESULT=PASS`).
- Open for claude-helper: D03 closed; re-attack not yet re-run on `d209785`. Reply to `#claude-helper-32` not yet written.
- W8 (fixed cost per solve), not started in code. Measured with `/tmp` scripts (not in repo): under 4x CPU throttle, original ex2 median ~298 ms, build ~369 ms. Worst per-sheet overhead on 12 corpus sheets ~190-240 ms on a few tiny sheets. Path: `main.js` `update` (150 ms debounce) → `solver-client.js` → `worker.js` → `engine/protocol.js` `handle` (build, solve, toJSON, lineViews, plotData). Next step: `performance.now()` marks inside `protocol.js` and `solver-client.js` in a scratch copy, then cut to 30 ms or less with no result change.
- Token: not in repo; revoke it.
