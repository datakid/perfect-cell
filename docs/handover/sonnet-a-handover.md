# Handover: sonnet-a

Branch `sonnet-a`. Head at time of handover: see `git log -1`. Gate: `node tools/check.mjs` prints PASS (unit 1026, props 29, corpus 69, golden 74, parity ok, lock ok). `--browser` 4/4.

## Done (all pushed)
- p1.s8 exact derivatives, p1.s9 phase 1 gate (STATUS sections "Phase 1 step 8/9").
- A1d whole-number slowness fixed; work test in `tests/unit/work.test.mjs`.
- A2 lock list extended (sonnet-3 M8, M10–M16).
- A3 mutation review and hardening tests: certify, units, interval, convexity, roots, exact (no survivors), rational (equivalent), sensitivity and infeasible (equivalent), qp and krawczyk (partly), lists and conditions (partly).
- Trunk merged repeatedly; the board comparison (`docs/coordination/compare.mjs`) prints open=0 new=0.

## In progress
- `src/engine/view.js` mutants: 19 generated, 10 run against the subset, survivors W007 and W010 not yet read or tested. Scratch copies in `docs/handover/scripts/a3/gm-view.json` and `.res.json`.
- Not yet run: `qp.js` and `krawczyk.js` survivors through full suite are done; `sets.js`/`tables` not mutated.

## Open items (recorded in STATUS)
- 16 `parse/lists.js` survivors: equivalence or pinning not decided (STATUS, "parse/lists.js").
- Numeric path limits: flat-tail `unbounded` cases; `minimize exp(4.5 ^ e) >= 10` (STATUS).
- Pixel noise up to 43 px in browser steps; cause not found (STATUS).
- Interval `ivPowInt` outward rounding gives lo = -5e-324 for a nonnegative square (STATUS, N008/N050); owner of `num/interval.js` to decide.
- `draft-004` corpus case fails from phase 5 until board task I5 is wired.
- Board task I5 and other phase 2–7 items belong to other agents; not started here.

## Mutation tooling
- `docs/handover/scripts/a3/genmut.py FILE PREFIX N SEED` writes operator mutants to `gm-PREFIX.json` in the cwd (run from a scratch dir).
- `mutrun.mjs LIST BUDGET [subset|full]` runs mutants; results in `LIST.res.json`. Set `TESTS='regex'` for subset. Each mutant has a 90 s timeout.
- Full `--mutate` was not run end to end; each mutant is run individually against the green baseline.
- Hand-written mutants must be `tests/mutants.json` entries with exact unique `find` strings; relock with `node tools/check.mjs --relock-tool tests/mutants.json`.

## Other branch: `origin/astra`
- Per the user: `astra` is a sandbox copy of this project. It holds a separate modular engine in `draft/` (`solve-sheet.mjs`, `two-phase.mjs`, `integer.mjs`, `solve-quadratic.mjs`, `solve-roots.mjs`, `global.mjs`, worker client), its own `index.html` editor, and a "conflict detection, repairs, sensitivity, budget limits" commit (`6fb3924`, 2026-12-13).
- Its README says it is a sandbox copy at `51cc3b0` and that engine work originally came from `8d7224e` (the manager commit on this repo's default line).
- Not merged into `sonnet-a` or `trunk`. Any comparison or port from it should be reviewed against PLAN.md and the gate, not taken as-is.

## Rules I kept
- No code comments in delivered code.
- Reports short; the gate line and the next action.
- Never loosen a tolerance to pass; record a decision in STATUS instead.
- Token: revoke the GitHub token that appears in the chat transcript; do not write it into the repo.
