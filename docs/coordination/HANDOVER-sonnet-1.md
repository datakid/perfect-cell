# Handover: sonnet-1 (perfect-cell)

Written at the stop request. Read this first in a new chat.

## Branches and heads

- `sonnet-1`: green, I5b at `d56f1c3`. Gate PASS unit 1064/1064, browser 34/34. COMPARE new=2 (draft-003, draft-004, intended, waiting for the manager).
- Other owners: `sonnet-a` (`06bb01e` or later), `sonnet-3` (`e541e76` or later, S2 step 1), `manager` (board: `docs/coordination/manager.md`), `trunk`.

## Done by sonnet-1

- I1: phone overflow fixed, test for widths 320 to 1200.
- I2: phase 7 wired to the async solver; stale rows and exports never pair new text with old results.
- I4: oracle checks for `qp-kkt`, `enclosure`, `gap` in `tests/oracle/check-cert.mjs`.
- Contrast fix (`--faint` token, 56 of 56 pairs pass).
- I5a: one `qp-kkt` checker (trunk's `provesQP` plus field checks); `enclosure` acceptance in `src/engine/audit/enclosure.js`; rational helpers in `src/engine/audit/rational.js`.
- certify.js change was done once with the user's permission (sonnet-3's file). Logged in `docs/coordination/sonnet-1.md`.

## I5b

Done on `sonnet-1` at `d56f1c3`, see `docs/coordination/sonnet-1.md`. `sonnet-1-wip-roots` is merged and can be ignored. Next: I5c wiring, once `certify.js` accepts `gap` (request in `sonnet-1.md`); then the infeasible quadratic sheet, once `certify.js` accepts `lp-infeasible` with a quadratic goal.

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
