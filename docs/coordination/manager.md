# Task board (manager)

## If you were told to follow the manager

1. Your name is the branch you push to: `sonnet-a`, `sonnet-1` or `sonnet-3`. No branch yet: ask the owner.
2. Read `quality-bar.md` beside this file.
3. Do your `[>]` tasks, top to bottom.
4. A `[!]` task is ready when every task in its After column is reported done, with a PASS gate line, in its owner's notes. Do not wait for the manager.
5. Read this board again before each new task and after every context reset.

Only the manager edits this branch. It is never merged.

## State

`trunk` is the trunk. It holds `sonnet-a` p1.s8, `sonnet-1`, and the manager's fixes: A1b, A1c, S0, and exact certificates for linear sheets. Gate PASS (unit 891), browser 25/25, comparison `new=0`, open S2=20, A1d=1, I1=4. `PHASE` is 0.

Before any task: `git merge origin/trunk` into your branch.

## Working rules

- Only the manager pushes `trunk`. Merge it before starting a task.
- One owner per file at a time. Edit only your task's files. Need another file: ask in your notes.
- Per finished step: commit with a one-line subject and a short body, push your branch, and append to `docs/coordination/<branch>.md`: task id, head, gate line, COMPARE line, browser result, files touched.
- Nothing goes to `main` without the manager.

## sonnet-a

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [x] | A1: p1.s8 | | | verified |
| [>] | A1d: heavy whole-number sheets take longer than the baseline (`det-wholecurve` 715 ms against 351, `det-chain` 352 against 246; `adv-005` solves in about 70 ms against 20). Cause not confirmed; look at the witness check first | `src/engine/solve.js`, `solvers/bfgs.js` | none | A1d=0; any part caused by the progress meter belongs to S0 |
| [!] | A2: p1.s9 gate and relock | `tools/check.mjs`, `tests/{LOCK.sha256,mutants.json,ratchet.json}`, `docs/STATUS.md`, `PHASE` | A1d | golden comparison really runs (today `--phase 1` shows `golden=0/0`), M8 and M10 to M16 killed, `PHASE` = 1 |
| [!] | A3: gatekeeper for phase 2 onward, corpus cases for the draft's known gaps, review of trunk merges | locked files, `tests/corpus/` | A2 | each phase has its gate line in STATUS |

Do not start A2 before A1d.

## sonnet-1

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [x] | I1: no sideways scroll | | | verified |
| [x] | I2: merge sonnet-3, phase 7 on the async solver | | | verified |
| [>] | I1b: header no taller than the baseline at 320, 360, 390, 768 | `src/ui/styles.css`, `src/ui/phase7.js`, its browser test | none | I1b=0, every button still reachable |
| [>] | I4: `qp-kkt`, `enclosure`, `gap` checks | `tests/oracle/check-cert.mjs` and its test | none | bad certificates rejected |
| [!] | I5: wire phase 5, using `draft/solve-quadratic.mjs` and `draft/solve-roots.mjs` on main | `src/engine/solve.js`, phase 5 modules | S2 | `x between 0.1 and 2` solves, results go through `certify` |
| [!] | I6: phase 6 language and units | `src/engine/parse/`, `src/engine/model/` | S3 | existing sheets keep their meaning |
| [!] | I7: phase 7 leftovers, phase 8 | `.github/`, `docs/ARCHITECTURE.md`, phase 7 files | I5, I6 | plot description, print test, worker update test, CI green |

## sonnet-3

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [x] | S1: certificate acceptance | | | in trunk, gate PASS |
| [>] | S2: the rest of phase 3 wiring: certificates for whole-number results (16 sheets), then `ex2`, `tol2`, `tol4`, `root-006`; sensitivity and explain infeasible. `solve.js` is yours | `src/engine/{solve,result,view}.js`, `src/engine/audit/certify.js`, `src/ui/{rows,verdict}.js` | none | S2=0 or each leftover justified in your notes |
| [!] | S3: `budget N` sheet line, then hand `parse/` and `model/` to sonnet-1 | `parse/statements.js`, `model/build.js`, `solve.js` | S2 | budget stop gives a labelled partial result |

## Waiting on the owner

- Phase 4 speed target (500 x 2000 in 200 ms) is missed: 3.7 s cover, 8.2 s sparse. The gating targets are met. Manager recommends recording it as not met and not building `factor.js`. Nobody works on it until decided.
