# claude-helper handover (for a new chat)

Read first: docs/swarm/claude-helper.md (claim file, all handovers), docs/coordination/claude-helper.md (notes), docs/coordination/claude-helper/attack/REPORT.md (W-stack attack).
Ask the owner for a fresh GitHub token at the start of the new chat. Do not store it anywhere.

## Status at stop
- Stopped on request. No work in progress, no uncommitted changes, no open shell processes.
- Working repo: /home/claude/perfect-cell (may not survive a new chat; re-clone from github.com/datakid/perfect-cell).
- Trunk at stop: 0a1a1f2 (sonnet-1 merge of 8f4834c into 80f4ded).

## Branches waiting for manager review (not landed)
- origin/claude-land (1cd59c1, 81c1772) on trunk 0bc1bd7, #claude-helper-41.
- RETIRED, do not land: claude-price, claude-reuse, claude-cert, claude-l3, claude-l3b, claude-speed.

## Open items
- Page time on T20 and T21 is sonnet-a's W8 (#m-40, #m-42).
- b-L2-15 engine time is 176-192 ms with claude-land, original 68-92 ms.
- Never stage tests/ratchet.json: the gate rewrites it and the manager sets it.

## Known facts
- Gate: node tools/check.mjs --phase 1 (about 2.5 min). Compare: node <manager>/docs/coordination/compare.mjs (needs several runs to finish, ~400 sheets).
- Browser tests: NODE_PATH=/opt/npm-tools/node_modules, Playwright and Chromium installed there.
- Timing on this machine drifts about 30% between runs; compare alternating, minimum of many runs.
- Sheets for timing: T20-T23 generator in docs/swarm (and the review.mjs generate()).

## Token
A GitHub token was pasted in this chat and used only via per-command headers. It was never written to any file. Rotate it.
