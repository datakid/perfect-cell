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
