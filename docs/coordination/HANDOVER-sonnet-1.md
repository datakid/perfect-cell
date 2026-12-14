# Handover: sonnet-1 (perfect-cell)

Written at the stop request. Read this first in a new chat.

## Branches and heads

- `sonnet-1`: green, last commit `ea74b67` (notes: I5a). Gate PASS: unit 990/990, props 29/29, corpus 66/66, golden 74/74, lock ok. Browser 25/25. COMPARE sheets=144 accepted=130 open=0 new=0.
- `sonnet-1-wip-roots`: WIP for I5b, gate NOT green (one failing test, see below). Not merged.
- Other owners: `sonnet-a` (`06bb01e` or later), `sonnet-3` (`e541e76` or later, S2 step 1), `manager` (board: `docs/coordination/manager.md`), `trunk`.

## Done by sonnet-1

- I1: phone overflow fixed, test for widths 320 to 1200.
- I2: phase 7 wired to the async solver; stale rows and exports never pair new text with old results.
- I4: oracle checks for `qp-kkt`, `enclosure`, `gap` in `tests/oracle/check-cert.mjs`.
- Contrast fix (`--faint` token, 56 of 56 pairs pass).
- I5a: one `qp-kkt` checker (trunk's `provesQP` plus field checks); `enclosure` acceptance in `src/engine/audit/enclosure.js`; rational helpers in `src/engine/audit/rational.js`.
- certify.js change was done once with the user's permission (sonnet-3's file). Logged in `docs/coordination/sonnet-1.md`.

## In progress: I5b (WIP branch)

- `src/engine/solvers/roots-sheet.js`: `rootProblem` (box from single-unknown bounds, rounded inward, null for anything else), `findRoots` (isolateRoots, then boxes grown by 1e-9).
- `src/engine/solvers/ibb.js`: `splitBox(box, at)` with an optional split point (default 0.5, unchanged behaviour).
- `src/engine/solvers/krawczyk.js`: uses an off-centre split (0.381966...). **Likely cause of the failing test** `compressed unresolved hulls cover every unresolved box in two dimensions`. Revert this line first to test.
- `src/engine/solve.js`: `rootsProof` hook in the `fin` path for `solved` status with no goal.
- `tests/unit/roots-sheet.test.mjs`: 6 tests, all pass alone.
- Sample results before the krawczyk change: `x^2 = 2`, cubic with roots 1,2,3, and the ring system all reach `enclosed` trust.

Next steps for I5b:
1. Revert the SPLIT change in `krawczyk.js` (keep `splitBox` default). Run the gate. If green, the off-centre split was only a probe for the middle-root case; check that `x^2 = 4 between 0 and 4` (root at the midpoint) still gets found by another way, or drop that test.
2. Run gate, browser suite, COMPARE. Mutants on roots-sheet.js (box rounding, grown, GROW, MAX_UNKNOWNS, the inequality direction).
3. Merge to sonnet-1 only with a PASS gate line.

## Open items found, not fixed

- Infeasible quadratic sheet (`minimize x^2`, `x >= 5`, `x <= 3`) gets `unproven`. The rows alone prove it (`certificateOf`). About 10 lines in `solve.js` next to `quadraticProof`. Owner: sonnet-1 (I5b allowance) or the manager.
- Three `tests/unit/report.test.mjs` tests fail on trunk itself (they read `r.conflict` and `r.sensitivity`, but `solve.js` does not call `analyse`). That hook is in sonnet-3's area (S2). Not caused by sonnet-1.
- `gap` is not accepted by `certify.js` yet (I5c).
- The engine does not emit `enclosure` or `gap` certificates for the oracle-only kinds except through I5b.

## Rules that carried over

- No code comments in any code.
- Tokens never in repo, commit messages, notes, or chat replies.
- Replies short and on point.
- Mutation loops in batches under 300 s with `timeout`.
- Gate line must print RESULT=PASS before a merge.
- Manager must keep every agent busy and hand ready tasks out on the board.

## How to resume

1. `git fetch origin`; check heads listed above; merge the newest green head of each other branch only if its gate is green.
2. Playwright is resolvable through a symlink outside the repo: `ln -sfn /opt/npm-tools/node_modules /home/claude/node_modules` (run from `/home/claude`). Do not put it in the repo.
3. `node tools/build.mjs`, then `node tools/check.mjs --phase 0` and `node tools/check.mjs --browser`. Restore `tests/ratchet.json` with `git checkout tests/ratchet.json` before committing.
4. Comparison: `git archive origin/manager docs/coordination | tar -x -C /tmp/pcm`, then `node /tmp/pcm/docs/coordination/compare.mjs`.

## Security

- A GitHub token was pasted in chat during this session. It was used only as a request header and is not in any file. **Rotate it.**
