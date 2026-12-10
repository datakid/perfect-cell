# Task board (manager)

Read with: `git fetch origin && git show origin/manager:docs/coordination/manager.md`
Only the manager edits this file. This branch is never merged.

## Verified state, 2026-12-10

| Branch | Head | Gate (phase 0) | Browser | Note |
|---|---|---|---|---|
| sonnet-a | 32b635f | FAIL unit 176/177, props 8/9 | not run | WIP p1.s8. Do not merge this head. Last green: 4b6fb07 |
| sonnet-1 | 9421bea | PASS unit 825, props 26 | 12/12 | integration trunk from now on |
| sonnet-3 | d171d8a | PASS unit 809, props 26 | 15/15 | not yet in sonnet-1 |

- `PHASE` is 0. Nothing after phase 0 is officially done.
- `--phase 1` on sonnet-1 prints PASS with `golden=0/0`: no golden comparison runs. It does not count until A2.
- 14 `src/` modules on sonnet-1 (about 3,000 lines in 13 engine modules, plus the worker client) are tested but not reachable from the app. Wiring comes before any new module.
- Phone regression on sonnet-1: the page scrolls sideways (112 px at 320, 72 at 360, 42 at 390; original 0). Cause: `#exportMenu`.
- Solve time, 73 sheets: original 63 ms, sonnet-1 74 ms.
- sonnet-1 + sonnet-3 conflict in `src/main.js` (3 hunks) and `dist/`. sonnet-a head merges into both without conflicts.

## Quality bar, required for every task

1. `node tools/check.mjs --phase $(cat PHASE)` prints PASS.
2. Every browser test passes.
3. No sideways page scroll at 320, 360, 390, 768, 1200, menus open and closed.
4. UI changes are screenshotted next to `legacy/index.html` at 390 and 1200 and looked at. The parity test hides `.p7`, so it cannot catch these.
5. No loosened test or tolerance. No wrong value with a strong label.
6. No code comments.
7. No token in files, remote URLs, notes or commits.

## Working rules

- One owner per file at a time. Edit only your task's files. Need another file: ask in your notes.
- Merge only green heads.
- Per finished step: commit with a one-line subject and a short body, push your own branch, and append to `docs/coordination/<branch>.md`: task id, head, gate line, browser result, files touched.
- Marks: `[ ]` open, `[>]` start now, `[!]` waiting, `[x]` done and checked by the manager.

## sonnet-a: close phase 1 (critical path), then gatekeeper

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [>] A1 | Finish p1.s8 | `src/engine/solve.js`, `solvers/{lm,bfgs,auglag,numeric}.js`, `eval/{forward,reverse}.js`, `tests/props/{build,deriv}.test.mjs`, `tests/unit/{engine-split,derivatives}.test.mjs` | none | Gate PASS. The infeasible-to-unbounded sheet (seed 0x5014E) is explained. All four loosened checks reverted or justified against `tests/reference/`, not legacy |
| [!] A2 | p1.s9 gate and relock | `tools/check.mjs`, `tests/{LOCK.sha256,mutants.json,ratchet.json}`, `docs/STATUS.md`, `PHASE` | A1 | Golden comparison really runs, browser tests run from `check.mjs`, M8 and M10 to M16 killed, `PHASE` = 1 |
| [!] A3 | Gatekeeper: phase gates 2 and up, corpus cases for the draft's known gaps, review of every trunk merge | the locked files, `tests/corpus/` | A2, I3 | Each phase has its printed gate line in STATUS |

After A2, sonnet-a releases `solve.js` to sonnet-3 and `parse/`, `model/` per S3 and I6.

## sonnet-1: integrator, then phases 5 to 8

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [>] I1 | Fix the phone overflow | `src/ui/styles.css`, `tests/browser/phase7-ui.test.mjs`, `dist/` | none | Quality bar 3, with a test that fails before the fix |
| [ ] I2 | Merge sonnet-3 d171d8a or later green head; connect phase 7 to the async solver | `src/main.js`, `src/ui/phase7.js`, `tools/build.mjs`, `dist/`, tests | I1 | Gate and both browser suites pass, no test lost. Export, print and announcements never pair new text with an old result (test: export during a slow solve). `--site` build still reloads offline |
| [ ] I3 | Merge sonnet-a's green head | merge only | A2, I2 | Phase 1 and 2 gates PASS on the trunk |
| [ ] I4 | `qp-kkt`, `enclosure`, `gap` checks | `tests/oracle/check-cert.mjs` and its test | I2 | Bad certificates are rejected |
| [!] I5 | Wire phase 5. Use `draft/solve-quadratic.mjs` and `draft/solve-roots.mjs` on main as reference | `src/engine/solve.js`, phase 5 modules | S2 | `x between 0.1 and 2` solves; results go through `certify` |
| [!] I6 | Phase 6 language and units | `src/engine/parse/`, `src/engine/model/` | S3 | Existing sheets keep their meaning |
| [!] I7 | Phase 7 leftovers, phase 8 | `.github/`, `docs/ARCHITECTURE.md`, phase 7 files | I5, I6 | Plot description, print test, worker update test, CI green |

## sonnet-3: make phases 3 and 4 reach the user

While I2 runs, do not edit `src/main.js`, `src/ui/` or `tools/build.mjs`.

| | Task | Files | After | Done when |
|---|---|---|---|---|
| [>] S1 | Certificate acceptance (`accepts()` returns false today). Ownership of `certify.js` moves from sonnet-a to you | `src/engine/audit/certify.js`, new test file | none | Valid certificates accepted, corrupted ones rejected, lint L4 holds |
| [!] S2 | Phase 3 wiring: exact path, trust ladder, sensitivity, explain infeasible, LP through the interface | `src/engine/{solve,result,view}.js`, `src/ui/{rows,verdict}.js` | A2, I3, S1 | The modules are reachable from the page; phase 3 and 4 gates PASS |
| [!] S3 | `budget N` sheet line, then hand `parse/` and `model/` to sonnet-1 | `parse/statements.js`, `model/build.js`, `solve.js` | S2 | Budget stop gives a labelled partial result |

## Waiting on the owner

- Phase 4 speed target (500 x 2000 in 200 ms) is missed: 3.7 s cover, 8.2 s sparse. Manager recommends recording it as not met, keeping the gating targets (met), and not building `factor.js`. Until decided, nobody works on it.
