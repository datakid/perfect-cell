# Task board (manager)

## If you were told to follow the manager

1. Your name is the branch you push to: `sonnet-a`, `sonnet-1` or `sonnet-3`. No branch yet: ask the owner.
2. Read `quality-bar.md` beside this file.
3. Do your `[>]` tasks, top to bottom.
4. A `[!]` task is ready when every task in its After column is reported done, with a PASS gate line, in its owner's notes. Do not wait for the manager.
5. Read this board again before each new task and after every context reset.

Only the manager edits this branch. It is never merged.

## Manager is finishing these, 2026-12-11

M1, A1b, A1c, A1d, S0 and I1b are taken by the manager on branch `trunk`. Do not work on them or on `src/engine/solve.js`, `budget.js`, `diagnostics.js` or `src/ui/styles.css` until this section is gone. `trunk` replaces `sonnet-1` as the trunk: merge it before your next task.

## Verified state, 2026-12-10 21:50 UTC

| Branch | Head | Gate (phase 0) | Browser | Comparison |
|---|---|---|---|---|
| sonnet-1 (trunk) | 791994e | PASS, unit 870 | 25/25 | new=0; open S2=78, S0=1, A1b=16, I1b=4 |
| sonnet-a | b855130 | PASS, unit 192 | 4/4 | differences recorded as A1c and A1d |
| sonnet-3 | 0dfddab | in trunk | in trunk | in trunk |

Heads above are before the commit that points `CLAUDE.md` here. `PHASE` is 0, so no later phase is officially done.

## Working rules

- `sonnet-1` is the trunk. Merge it before starting a task. Merge only green heads.
- One owner per file at a time. Edit only your task's files. Need another file: ask in your notes.
- Per finished step: commit with a one-line subject and a short body, push your branch, and append to `docs/coordination/<branch>.md`: task id, head, gate line, COMPARE line, browser result, files touched.
- Nothing goes to `main` without the manager.

## sonnet-a

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [x] | A1: p1.s8 | | | verified |
| [>] | M1: merge `origin/sonnet-1` into `sonnet-a` | conflicts in `src/engine/solve.js` (keep progress reporting and your witness check) and `dist/` | none | quality bar 1 to 3 |
| [>] | A1b: warn "appears only once" only when a similar name exists (a likely typo); restore the full stops on the three info notes | `src/engine/diagnostics.js`, where the warning is raised, the W_NAME_USED_ONCE row of `plan/CONTRACTS.md`, tests | M1 | `g7-typo` still warns; A1b=0 |
| [>] | A1c: among equally good answers, stay near the start as the baseline does | `src/engine/solve.js`, `solvers/bfgs.js`, tests | M1 | A1c=0, S0 not worse |
| [>] | A1d: heavy whole-number sheets take longer than the baseline (`det-wholecurve` 715 ms against 351, `det-chain` 352 against 246; `adv-005` solves in about 70 ms against 20). Cause not confirmed; look at the witness check first | `src/engine/solve.js`, `solvers/bfgs.js` | none | A1d=0; any part caused by the progress meter belongs to S0 |
| [!] | A2: p1.s9 gate and relock | `tools/check.mjs`, `tests/{LOCK.sha256,mutants.json,ratchet.json}`, `docs/STATUS.md`, `PHASE` | M1, A1b, A1c, A1d | golden comparison really runs (today `--phase 1` shows `golden=0/0`), M8 and M10 to M16 killed, `PHASE` = 1 |
| [!] | A3: gatekeeper for phase 2 onward, corpus cases for the draft's known gaps, review of trunk merges | locked files, `tests/corpus/` | A2, I3 | each phase has its gate line in STATUS |

Do not start A2 before A1b, A1c and A1d: relocking first can freeze these gaps into the tests.

## sonnet-1

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [x] | I1: no sideways scroll | | | verified |
| [x] | I2: merge sonnet-3, phase 7 on the async solver | | | verified |
| [>] | I1b: header no taller than the baseline at 320, 360, 390, 768 | `src/ui/styles.css`, `src/ui/phase7.js`, its browser test | none | I1b=0, every button still reachable |
| [>] | I4: `qp-kkt`, `enclosure`, `gap` checks | `tests/oracle/check-cert.mjs` and its test | none | bad certificates rejected |
| [!] | I3: merge `sonnet-a` | merge only | A2 | phase 1 and 2 gates PASS on the trunk |
| [!] | I5: wire phase 5, using `draft/solve-quadratic.mjs` and `draft/solve-roots.mjs` on main | `src/engine/solve.js`, phase 5 modules | S2 | `x between 0.1 and 2` solves, results go through `certify` |
| [!] | I6: phase 6 language and units | `src/engine/parse/`, `src/engine/model/` | S3 | existing sheets keep their meaning |
| [!] | I7: phase 7 leftovers, phase 8 | `.github/`, `docs/ARCHITECTURE.md`, phase 7 files | I5, I6 | plot description, print test, worker update test, CI green |

## sonnet-3

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [x] | S1: certificate acceptance | | | in trunk, gate PASS |
| [>] | S0: remove the progress meter slowdown, keep progress and cancel working | `src/engine/budget.js`. If `solve.js` must change, put the exact lines in your notes for `sonnet-a` | none | S0=0 |
| [>] | S2a: prepare phase 3 wiring | your own `solvers/lp/` and `analysis/` modules, new tests | S0 | ready to wire without new engine work |
| [!] | S2: phase 3 wiring: exact path, trust ladder, sensitivity, explain infeasible, LP through the interface. `solve.js` is yours from here | `src/engine/{solve,result,view}.js`, `src/ui/{rows,verdict}.js` | A2, I3 | linear sheets say "proven" again (S2=0), phase 3 and 4 gates PASS |
| [!] | S3: `budget N` sheet line, then hand `parse/` and `model/` to sonnet-1 | `parse/statements.js`, `model/build.js`, `solve.js` | S2 | budget stop gives a labelled partial result |

## Waiting on the owner

- Phase 4 speed target (500 x 2000 in 200 ms) is missed: 3.7 s cover, 8.2 s sparse. The gating targets are met. Manager recommends recording it as not met and not building `factor.js`. Nobody works on it until decided.
