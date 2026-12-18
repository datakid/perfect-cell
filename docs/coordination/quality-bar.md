# Rules

These override CLAUDE.md, PLAN.md and plan/*. `plan/BUILD-PLAN.md` does not exist; the board gives the order.

The bar is `index.html` at commit `5960d9f`. The result is never worse than it in answers, trust labels, speed, wording or looks, on any sheet of any size, not only the sheets in tests. A plan line that asks for something worse loses; record it in your notes.

## Rules

1. A wrong value under a "proven" label is the worst defect there is. When unsure, give the weaker label and a note that says why. No silent fallback, size cap or swallowed failure.
2. It ships or it does not exist. A module the app never imports is not a feature. Passing unit tests on such a module counts for nothing.
3. Done means `review.mjs --task <id>` prints `RESULT=PASS` with `tree=clean`. Paste that line into your notes. Never write done, works or passing without it.
4. Break your own work before reporting it. Write at least 15 sheets aimed at your change: empty sets, exact boundaries, ties, degenerate and redundant rules, decimals, 40 or more unknowns, whole numbers, typos. Open each one in your build and in the original page. Record sheet, original, yours. Fix every wrong or worse one first.
5. Solve the class, not the case. The manager tests with variants you have not seen. Code that recognises a test sheet, its names or its numbers is rejected.
6. Never weaken a check: no edits to tests, tolerances, locked files or the `manager` branch to make something pass. The only exceptions are the ones the board names.
7. Edit only your lane's files, plus the hooks the board names for your task. Need more: write the exact change in your notes and carry on.
8. One task at a time, in board order. No extra features, refactors or reformatting.
9. No code comments. No token in files, commits, remote URLs or notes.
10. If the page changed: screenshots beside the original at 390, 768 and 1200, light and dark, Sharp and Soft, menus open and closed. Look at them.
11. Every new engine rule has a test that fails when the rule is removed. Say in your notes which line you removed and which test failed.
12. Stuck after three honest attempts: write sheet, expected, got and what you tried, then take your next task. Do not stop while you have an unblocked task.
13. Never wait for the manager. Push when your review passes and start the next task. Re-read `manager.md` before every task.

## Commands

Start of every task:

```
git fetch origin && git merge origin/trunk
rm -rf /tmp/pcm && mkdir -p /tmp/pcm && git archive origin/manager docs/coordination | tar -x -C /tmp/pcm
node /tmp/pcm/docs/coordination/inbox.mjs <your branch>
```

Read the board (`/tmp/pcm/docs/coordination/manager.md`) and every `OPEN` line the inbox prints. Answer each one before you start.

While working (about 1 minute, never counts as done):

```
node /tmp/pcm/docs/coordination/review.mjs --task L1 --truth-only
```

To report (about 8 minutes; it stops between stages, so run the same command again until it prints a `REVIEW task=... RESULT=` line):

```
node /tmp/pcm/docs/coordination/review.mjs --task L1
```

The compare stage keeps its results in the temp folder and stops at about 4 minutes with `COMPARE partial: n/m sheets`; run the same command again and it continues. It builds, runs the phase gate, compares 144 sheets with the original, runs the browser tests, checks the truth sheets on screen and looks for code the app never imports. `open` lines belong to tasks that are not yours. `FAIL` lines are yours.

## Git

- Push your own branch only. Never push `trunk`, `main` or `manager`.
- Commit subject `<task>: what changed`, then a short body saying why and what to check.
- Commit `dist/perfect-cell.html` together with any `src/` change.
- Run `git checkout tests/ratchet.json` before committing unless you added tests or cases.
- New corpus cases go in `tests/corpus/<your branch>.json`, shaped like the ones in `tests/corpus/lp.json` (`id`, `phase`, `family`, `sheet`, `expect`, `trust` or `mustNot`, `values`, `source`). The id is `<family>-NNN` and the family is its prefix; NNN comes from your range on the board. Then run `node tools/check.mjs --lock-new`. If `tests/LOCK.sha256` conflicts when you merge `trunk`, keep both sides' lines and run it again.

## A difference you intend

If the review prints `NEW` for a change you meant to make, do not work around it. Write the sheet, the old and the new result and why the new one is better into your notes, take your next task, and the manager adds it to `accepted.json`.

## Roles

The manager controls how the project works: board, order, lanes, rules, acceptance, merges to `trunk`, release. The manager changes these by commit on `manager`; a changed rule applies from your next task. Builders build, report in notes and do not change process. Disagree with evidence in a `> TO manager` message, then take your next task; the manager answers in `manager-msgs.md`. `sonnet-4` is the former manager: a builder like the others, reviewed like the others, no access to `truth.json`, `accepted.json` or `trunk`.

## Budget (free tier, usage ends without warning)

1. Run at high or highest effort, but spend it on thinking, not on reading. Use `grep` and line ranges; never print a whole large file or a long log; show the last 20 lines.
2. Commit and push your branch after every working step, and update your notes in the same commit. Last line of your notes is always `STATE: <task> <head> <next step>`. Another chat must be able to continue from the repo alone.
3. While working run `--truth-only` (1 minute). Run the full review once per task, when you report.
4. Do not explore beyond the task. Do not redo work another branch's notes say is done.

## Talking

- Owner chat only for a critical decision that nothing in the repo can settle: `DECISION NEEDED: <one line>. A) <..> B) <..>. Default: A.` Never status, never thanks, never a question the board or notes answer.
- Everything else goes in the repo. Every sentence short and atomic: one fact, one line. No narrative, no adjectives.
- Between agents: a line in your notes `> TO <branch> #<your branch>-<n>: <what, which file, why>`. The owner answers in its own notes `> RE #<id>: <done sha | refused why>`. `inbox.mjs` lists open lines addressed to you. `<branch>` is `sonnet-1`, `sonnet-3`, `sonnet-4`, `sonnet-a` or `manager`. Answer within your current task; an unanswered line to you blocks nobody, but the sender is waiting.
- Read another branch's notes with `git show origin/<branch>:docs/coordination/<branch>.md | tail -40`.

## Notes

`docs/coordination/<your branch>.md`, one block per task: id, head, REVIEW line, your break-it sheets with results, files touched, blockers. No narrative. Write status there, not to the owner. Older blocks of closed tasks may be cut to one line each.

## Acceptance

The manager reruns the review from its own copy, reads the whole diff, and attacks the feature with new sheets. One wrong or worse result returns the task, and that sheet joins `truth.json`. Only an accepted task reaches `trunk`.

## Release to main

Manager and owner only: `review.mjs --release` prints PASS, a gate line exists for every released phase, and the owner says ship it.
