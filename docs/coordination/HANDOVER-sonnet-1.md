# Handover: sonnet-1 (nonlinear answers and proofs)

Read first: `docs/coordination/manager.md` (board, your lane and order), `docs/coordination/quality-bar.md` (gate, COMPARE, review, inbox), `docs/coordination/sonnet-1.md` (your log, one section per task, newest last).

## State

- Branch `sonnet-1`, head `0a1a1f2` = trunk. Your work `8f4834c` is on trunk (manager merged it). Nothing uncommitted.
- Trunk moved on since; this head is trunk. Always merge `origin/trunk` before starting.
- Manager review of `8f4834c` (message #m-35): gate 1231, compare new=0 after accepting the N_ENCLOSED_ASSUMPTION notes and adv-704, browser 51/51, truth N2 1/1, N3 2/2, N1 4/6, all-truth 59/63.

## Your lane

Owned files: `solvers/{numeric-path,numeric,auglag,bfgs,lm,qp,krawczyk,ibb,box-sheet,gap-sheet,roots-sheet,numeric-proofs,clean}.js`, `eval/`, `num/interval.js`, `classify/`, `audit/enclosure.js`, `audit/floatproof.js`. Cross-lane changes go by `> TO <branch> #<id>:` message.

Done and landed:
- I5b bounded roots as enclosures (`roots-sheet.js`).
- I5c gap certificates (`gap-sheet.js`, checker `provesGapFloat` in `audit/floatproof.js`, float intervals with centred form; the old exact gap checker was removed).
- Float-interval enclosure for sin/cos/exp equations (`provesEnclosureFloat`), with `N_ENCLOSED_ASSUMPTION` when a function needs it. certify tries the exact check first.
- `lp-infeasible` for quadratic goals (certify.js change the user allowed), `conflictOf` for quadratic goals (`analysis/infeasible.js`).
- Clean answers (`solvers/clean.js`): snaps unknowns to 0, start value or a short round value when every rule and the goal allow it; removes -0.
- Convexity wired (`classify/convexity.js`): convex smooth sheets read verified; nonsmooth excluded.
- Proof dispatch lives in `solvers/numeric-proofs.js`, called from `numeric-path.js`. `solve.js` has four lines in `fin`.

## Open items in your lane (from manager #m-35)

1. Phase-8 corpus cases still failing or slow: `root-706` (x^2+y^2=1, x=y in box 0..2, expect enclosed), `nlp-705` (maximize x*y, x+y=10, expect optimal verified 5,5), `cvx-703` (minimize 1/x + x, x>=0.1, expect verified x=1), `cvx-705` (minimize sqrt(1+x^2) - x/2, expect verified x=sqrt(3)/3), and `b-N1-18` (187 ms, enclosed, was 2 ms). Check each with the corpus runner after merging trunk.
2. T26 and T27 (maximize a polynomial on `x between -5 and -3`, answer must be 1,427 and 1,530, optimal): sonnet-b already has the fix (N1a, commit `6e89b7d`). Do not duplicate it. See #m-36.
3. Speed: the root search is capped at 3e4 work units; `x^2-4x+4=0` solves in about 90 ms. Keep an eye on the slow tail.

Not ours: L1b fuzz `wrong-high=15` (all whole-number sheets labelled exact with a broken rule, sonnet-3's lane).

## How to run the checks

- Gate: `node tools/build.mjs && node tools/check.mjs --phase 1` (takes ~4 min; run in background with nohup, then read the log).
- Browser: `node tools/check.mjs --browser` (about 3 min; two earlier runs failed once on load-related timing, then passed).
- COMPARE: `node /tmp/pcm/docs/coordination/compare.mjs` after `git archive origin/manager docs/coordination | tar -x -C /tmp/pcm`.
- Truth/review: `node /tmp/pcm/docs/coordination/review.mjs --truth-only --task N1`.
- Before committing: `git checkout origin/trunk -- tests/ratchet.json` if the ratchet only changed by the run.
- Mutants: write a small python runner that swaps one line, runs the unit tests of the touched module, and restores. Earlier runners are lost with the chat; recreate as needed.

## Working rules (from the user)

- No code comments in any code.
- Quality of the app is the priority; no lower quality than the initial code.
- Chat replies very concise; work over talk.
- Commit messages in GitHub style; notes in `sonnet-1.md`.

## Credentials

The GitHub token given by the user is stored only in `/home/claude/.cred/askpass.sh` (outside the repo, never committed). It is not in the repo. The token has been pasted in chat and should be rotated by the user. In a new chat the user must supply a token again; set `GIT_ASKPASS` to a helper that prints `x-access-token` for the username and the token for the password. Never write the token into any file in the repo.

## Restart steps

1. `git clone https://github.com/datakid/perfect-cell.git` with the askpass helper; `git checkout sonnet-1`; `git merge origin/trunk`.
2. Read the manager board on `origin/manager` (`docs/coordination/manager.md`), re-read before each task.
3. Continue from open item 1.

## State after the convex rules were withdrawn

- V1 (wrong "verified") belongs to `claude-helper` and blocks release. Until it lands: do not edit `solvers/numeric-proofs.js` or `classify/convexity.js`, and nothing from this branch goes to trunk (#m-55, #m-57).
- `8ade430` to `68f542d` carry rules that label wrong minima "verified"; the commit after them removes those rules.
- `nlp-705`, `cvx-703`, `cvx-705` are not done. They fail at phase 8 (344/347); phase 1 passes, 174/174.
- Kept: root lists obey limits and list each root once, roots stay where they were found, box edges, defined names in root and gap proofs, shorter gap search.
- Next: after V1 lands, merge trunk, take V1's side on the convex path, rerun gate and review.
