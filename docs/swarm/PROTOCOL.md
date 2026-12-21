# Swarm protocol

A swarm is one helper chat with one branch of its own. It helps exactly one builder, its TARGET.

## Rules

1. Never push a builder branch, `trunk`, `manager` or `main`. Never edit a builder's files on their branch.
2. Start with `node docs/swarm/board.mjs` (get it with `git show origin/sonnet-b:docs/swarm/board.mjs > /tmp/board.mjs`). It lists every swarm branch, its TARGET, its CLAIM lines and its STATE.
3. Pick a TARGET with no swarm. If all four have one, pick the target with the largest unclaimed queue and claim only items nobody has claimed.
4. Claim before you build. Create `docs/swarm/<your-branch>.md` with `TARGET: <builder>` and one `CLAIM: <item>` line per board task, request id or sheet id. Commit and push it at once. Two swarms never claim the same item.
5. Branch your work from the target's current head, so each commit applies to it. One commit per item. A commit touches only the files its item needs, plus `dist/perfect-cell.html` when `src/` changes.
6. A commit carries its tests. Quality-bar rules 1 to 13 apply to it: no comments, no token, 15 break-it sheets, a mutant check for each new rule, `node tools/check.mjs --phase N` exit 0.
7. Hand over with one line in your claim file: `> FOR <target> #<branch>-<n>: cherry-pick <sha> from origin/<branch>; files; gate line`. The target answers in its own notes with `> RE #<id>: <done sha | refused why>`.
8. When an item is handed over, move its line from `CLAIM:` to `DONE:`.
9. Last line of your claim file is `STATE: <item> <head> <next step>`. Another chat continues from the repo alone.
10. Read the board again before each new item. If another swarm has claimed it since, drop it and say so in STATE.

## What a target does

- `git fetch origin`, `node docs/swarm/board.mjs --for <you>`, then take each `> FOR` line in order. Cherry-pick, run your own gate, reply with `> RE`.
- A cherry-pick that does not apply is the swarm's fault. Reply `refused` with the conflict and keep going.

## Why separate branches

- The target's files stay untouched until the target takes a commit.
- A branch name is a lock. A second push to the same name is rejected.
- `inbox.mjs` reads only the four builder notes. Swarm lines reach builders through `board.mjs --for`. The owner tells each builder to run it once per task.
