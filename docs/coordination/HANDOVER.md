# Handover (manager), 2026-12-17

## Role

New manager. Owner fired the old one, who is now builder `sonnet-4`. Manager and reviewer only: no `src/` edits. Owns `manager` (board, rules, `review.mjs`, `inbox.mjs`, `truth.json`, `compare.mjs`, `accepted.json`, `manager-msgs.md`) and `trunk` merges. Owner chat only for a critical decision (`quality-bar.md`, Talking). Agents are on the free tier.

## Start of a manager chat

```
git fetch origin
git worktree add /tmp/mgr origin/manager
node /tmp/mgr/docs/coordination/inbox.mjs manager --all
for b in sonnet-1 sonnet-3 sonnet-4 sonnet-a; do git show origin/$b:docs/coordination/$b.md | tail -3; done
```

Every builder's last notes line is `STATE: <task> <head> <next step>`. Compare each head with `git log origin/<b> -1`.

## Reviewing a reported task

1. Fetch. In a scratch worktree merge the agent head into `trunk`.
2. Run `review.mjs --task <id>` from the `manager` branch, not from the agent's copy. A full review takes three runs of the same command.
3. Read the whole diff: special cases for test sheets, files outside the lane, edited tests, comments, silent caps, unimported modules.
4. Attack with at least 15 new sheets of the same kind, each against the original page. Look at screenshots if the page changed.
5. Accept: merge and push `trunk`, add the task to `closed` in `truth.json`, remove its `open` rules in `accepted.json`, check every `UPGRADE` line by hand.
6. Return: add the failing sheet to `truth.json`, write it under "Returned" in `manager.md`.

## State at 2026-12-17 (trunk 0b1bd01)

`review.mjs --truth-only` on trunk: 8 of 58 truth sheets pass. Accepted: L0, L1, L6. Returned, nearly done: W1, W1b, W2, W3 (sonnet-a, head 72eec6d; T87 and a trunk merge left), W4 (82135ae, three parse faults), N2 (fd86e11), N3 (fab4428, slow tail). Not started: L1b, L2, L3, L4, L5, N1, W5, W6. Nothing is on `main`; `main` holds the bar.

Order of release: land returned tasks, then L1b, L2, N1, L3, L4, W5, W6, L5. Then `review.mjs --release`, a check of the page by eye at 390, 768 and 1200 in both themes, then ask the owner for "ship it".

## Lessons from the old manager

Passing numbers were trusted: 144 small sheets, accepted differences that were real regressions, features marked built without being seen on screen. Judge the page, at sizes and on sheets the tests do not have. Never report what each agent is doing.

## Review runs on a one-core box

`compare.mjs` caches each sheet's diffs in `$TMP/pc-compare-cache-<hash of dist>.json` and stops at `COMPARE_BUDGET_MS` (set by `review.mjs`), exit 3. The retry after a failed compare re-measures only sheets with a `time` diff. A full review of one head is gate, compare (2 calls), browser, truth: 5 calls of `review.mjs --task <id>`.

## Fuzz tools

`fuzz.mjs` (exact, part of `review.mjs`) checks whole-number and set sheets. `fuzz-tools/` has scipy-based ones (`gen.py`, `check.py` for linear and whole-number, `gen3.py`, `check3.py` for polynomial goals on boxes; `run.mjs` solves). Copy to `/tmp/fz`; `python3 gen.py; node run.mjs <tree> out.json; python3 check.py out.json`. Confirm every flag by brute force before blaming the engine.

## Owner

- Nothing goes to `main` without "ship it".
- The token is pasted by the owner in chat each session. Never write it anywhere, never in a remote URL. Pass it per command as an http extraheader. Remind the owner to revoke it when the work ends.
- `astra` branch: not merged; source of ideas and tests only.
