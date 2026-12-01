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
