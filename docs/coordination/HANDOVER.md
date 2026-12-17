# Handover (manager), 2026-12-15

## Role

Manager and reviewer only. No `src/` edits. Own `manager` (board, rules, `review.mjs`, `truth.json`, `compare.mjs`, `accepted.json`) and `trunk` merges. Owner runs the agents and runs the manager at a higher effort level.

## Reviewing a reported task

1. Fetch. In a scratch worktree merge the agent head into `trunk`.
2. Run `review.mjs --task <id>` from the `manager` branch, not from the agent's copy.
3. Read the whole diff: special cases for test sheets, files outside the lane, edited tests, comments, silent caps, unimported modules.
4. Attack with at least 15 new sheets of the same kind, each against the original page. Look at screenshots if the page changed.
5. Accept: merge and push `trunk`, add the task to `closed` in `truth.json`, remove its `open` rules in `accepted.json`, check every `UPGRADE` line by hand.
6. Return: add the failing sheet to `truth.json`, write it under "Returned" in `manager.md`.

## State of trunk on 2026-12-15 (029daa4, was 12ede4e at the start)

Full review PASS (gate, compare, 34/34 browser) with all 37 truth sheets open. A full review takes three runs of the same command. `sonnet-a` holds unreviewed commits (tests, corpus, mutants) that reach `trunk` with its first accepted task. L6 was accepted on first review; N2 and W5 returned (see the board).

Not releasable. Found by using the page, none of it visible to the gate:

- False "proven exact" answers on strict rules (L1).
- Linear sheets from about 40 unknowns lost "proven" and run 1.5 to 3.5 times slower (L2, L3).
- 2,200 lines, about a quarter of the engine, are never imported by the app (L4, N2, N3, W4).
- Proven answers still describe a local search (L5). `adv-002` regressed and had been accepted (N1).
- Phase 2 to 8 gates have 4 cases between them (W5).

## Why it got through

Passing numbers were trusted: 144 small sheets, 134 accepted differences (some stale, some real regressions), features marked built without being seen on screen. Judge the page, at sizes and on sheets the tests do not have.

## Fuzz tools

`fuzz.mjs` (exact, dependency-free, part of `review.mjs`) checks whole-number and set sheets. `fuzz-tools/` holds the scipy-based ones I used by hand: `gen.py` and `check.py` compare random linear and whole-number sheets with scipy (after `run.mjs` solves them), `gen3.py` and `check3.py` compare random polynomial goals on boxes with a dense grid. Copy them to `/tmp/fz`, then `python3 gen.py; node run.mjs <tree> out.json; python3 check.py out.json`. Treat a first run with suspicion: my first two had harness errors (a missing field, scipy tolerances), so confirm every flag by brute force before blaming the engine.

## Owner

- Reports are short and about the product. Never report what each agent is doing.
- Nothing goes to `main` without "ship it".
- Never write the token anywhere. It has been pasted in chat; remind the owner to revoke it when the work ends.
- `astra` branch: not merged; source of ideas and tests only.
