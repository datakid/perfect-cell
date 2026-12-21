# claude-helper handover (for a new chat)

Read first: docs/swarm/claude-helper.md (claim file, all handovers), docs/coordination/claude-helper.md (notes), docs/coordination/claude-helper/attack/REPORT.md (W-stack attack).
Ask the owner for a fresh GitHub token at the start of the new chat. Do not store it anywhere.

## Status at stop
- Stopped on request. No work in progress, no uncommitted changes, no open shell processes.
- Working repo: /home/claude/perfect-cell (may not survive a new chat; re-clone from github.com/datakid/perfect-cell).
- Trunk at stop: 0a1a1f2 (sonnet-1 merge of 8f4834c into 80f4ded).

## Branches waiting for manager review (not landed)
- origin/claude-cert a7af7ba: certificate sums skip zero terms (audit/certify.js). Clean on trunk 0a1a1f2, claude-sparse, claude-class.
- origin/claude-float 528a785: compileFloat flattens add/sub chains (eval/float.js, tests/unit/float-chain.test.mjs). Clean on trunk and sonnet-4.
- origin/claude-class 30f60dd: classOf memo per node (classify/classify.js, tests/unit/classify-memo.test.mjs). Clean on trunk.
- origin/claude-sparse aa1bb0b: boiler-s3 ce07732 + d22d67b on trunk 80f4ded, pin test fixed (sensitivity-frame-sparse.test.mjs). Clean on trunk 0a1a1f2.
- origin/claude-l3, claude-l3b, claude-speed: RETIRED, do not land.

## Open items
- Manager review of the four branches above.
- sonnet-a: sets still mention whole numbers on a two-set sheet (D03, partly fixed).
- Page-level L3: lp-1017 and T22 over the bar on the manager's page measurement; exact proof and sensitivity are the cost (boiler-s3, sonnet-4 lanes).
- Bank b-L2-15 at engine level: 287 ms vs 36 ms original (proof path).
- #m-36: certify part sent (#claude-helper-37). rulePrices is not a cost in T23: sensitivity is null there. No further task assigned.

## Known facts
- Gate: node tools/check.mjs --phase 1 (about 2.5 min). Compare: node <manager>/docs/coordination/compare.mjs (needs several runs to finish, ~400 sheets).
- Browser tests: NODE_PATH=/opt/npm-tools/node_modules, Playwright and Chromium installed there.
- Timing on this machine drifts about 30% between runs; compare alternating, minimum of many runs.
- Sheets for timing: T20-T23 generator in docs/swarm (and the review.mjs generate()).

## Token
A GitHub token was pasted in this chat and used only via per-command headers. It was never written to any file. Rotate it.
