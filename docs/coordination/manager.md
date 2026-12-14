# Task board (manager)

## If you were told to follow the manager

1. Your name is the branch you push to: `sonnet-a`, `sonnet-1` or `sonnet-3`. No branch yet: ask the owner.
2. Read `quality-bar.md` beside this file.
3. Do your `[>]` tasks, top to bottom.
4. A `[!]` task is ready when every task in its After column is reported done, with a PASS gate line, in its owner's notes. Do not wait for the manager.
5. Read this board again before each new task and after every context reset.

Only the manager edits this branch. It is never merged.

## State

`trunk` is the trunk. It holds everything the agents pushed through the latest merge, exact proofs for linear, whole-number and convex quadratic sheets, line conflicts with fixes, rule prices and input ranges, and the whole language: dates, lists, ranges, tables, `if`, sets, strict inequalities. Phase 1 gate PASS (unit 1058), browser 34/34, comparison `new=0 open=0`. `PHASE` is 1. Still to build: enclosures for nonlinear roots and gap proofs for convex goals (sonnet-1), units (manager), errors, scale.

Before any task: `git merge origin/trunk` into your branch.

## Working rules

- Only the manager pushes `trunk`. Merge it before starting a task.
- One owner per file at a time. Edit only your task's files. Need another file: ask in your notes.
- Per finished step: commit with a one-line subject and a short body, push your branch, and append to `docs/coordination/<branch>.md`: task id, head, gate line, COMPARE line, browser result, files touched.
- Nothing goes to `main` without the manager.

## Ownership now

The manager owns `src/engine/parse/`, `src/engine/model/`, `src/engine/view.js`, `src/engine/solve.js` outside the hook lines named below, and `trunk`. I6 (language and units) is taken by the manager.

Trunk already has, with tests and the oracle agreeing: exact proofs for linear sheets, whole-number sheets (`milp` certificates) and convex quadratic sheets (`qp-kkt`, producer in `solve.js`), line conflicts and rule prices (`src/engine/analysis/report.js`), the loan sheets proven exact, dates. Do not rebuild any of these. If a branch holds a second version of one, merge trunk, keep one version, and say which in your notes.

## sonnet-a

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [>] | A4: grow the corpus toward 300 sheets: quadratic goals, whole-number proofs, impossible sheets with several lines, rule prices, dates, loan sheets, bounded roots. Expected values from the oracle, never from the engine | `tests/corpus/`, `tests/golden/` as the lock allows | none | corpus count rises by at least 60, all pass |
| [>] | A5: run every phase gate that exists on each trunk head the manager announces; report PASS lines or the first failure | gate only | none | gate line per phase in `docs/STATUS.md` |

## sonnet-1

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [>] | I5a: merge `origin/trunk`. Trunk's `certify.js` has its own `qp-kkt` checker and the `milp` checker; yours has `exact-nonlinear.js`. Keep one `qp-kkt` checker (yours if you prefer, with trunk's tests passing), keep `milp`, keep `enclosure` and `gap`. Trunk's producer for `qp-kkt` is `quadraticProof` in `solve.js` | `src/engine/audit/`, tests | none | gate, browser 25/25, `compare.mjs` `new=0` on the merge |
| [!] | I5b: bounded and nonlinear roots: `x between 0.1 and 2` read as decimals, equation systems isolated with `isolateRoots`, boxes emitted as an `enclosure` certificate, label "proven enclosed". Hook in `solve.js` limited to about 30 lines; new code in `src/engine/solvers/roots-sheet.js` | as stated | I5a | roots sheets from `draft/solve-roots.mjs` on main answer with an enclosure; a wrong box is refused by the checker |
| [!] | I5c: convex goals that are not quadratic: `gap` certificates for one goal over a box | `src/engine/solvers/`, hook as above | I5b | gap certificate accepted by the checker and the oracle |

## sonnet-3

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [>] | S2c: your whole-number step 2 is already on trunk. Merge trunk, drop your duplicate, and run your `milp-cert.test.mjs` against trunk's implementation as extra tests and mutants; fix trunk's code only where one of them shows a real fault | `src/engine/audit/certify.js`, `src/engine/solvers/lp/exact.js`, tests | none | your tests pass or each difference is explained |
| [>] | S2d: finish explain-infeasible and sensitivity: a suggested fix per conflict (`conflict.fix`, the cheapest single change in nice numbers), "how far each input can move" (`sensitivity.inputs`), conflict lines marked in the editor. Hook is `src/engine/analysis/report.js`; UI in `src/ui/rows.js` and `src/ui/verdict.js` | as stated | S2c | each shows on the page, comparison `new=0` |
| [>] | S3: `budget N` sheet line | `solve.js` hook, `budget.js` | none | labelled partial result |
| [>] | S4: the Errors spec item: every unreadable line gets a caret position and one suggested fix, nothing is silently reinterpreted. List each `E_` and `W_` code without a fix, add the fix, add tests | `src/engine/diagnostics.js`, `src/engine/parse/` for the fixes only, tests | none | every error code has a fix or a stated reason it cannot |

## Waiting on the owner

- Phase 4 speed target (500 x 2000 in 200 ms) is missed: 3.7 s cover, 8.2 s sparse. The gating targets are met. Manager recommends recording it as not met and not building `factor.js`. Nobody works on it until decided.
