# Manager handover (end of session, 2026-12-21)

Work stopped by owner. Next manager: read this file, then HANDOVER.md, manager.md, quality-bar.md. Run `node docs/coordination/inbox.mjs manager --all`.

## State at stop
- trunk: 0a1a1f2 (landed: L1, L1b, L2, L4, L5, L6, W1 to W7, N2, N3 via sonnet-1's 8f4834c merged with 80f4ded)
- manager: this branch
- main: untouched. Nothing goes to main without the owner's "ship it".
- Gate at PHASE=1: pass. Phase 8 gate on trunk: 338 of 342 corpus cases pass.
- Last full review: N1 on 0a1a1f2 (gate ok, compare ok, browser 51/51, truth 4/6).
- Truth: 59 of 63 pass. Failing: T26, T27 (N1, polynomial goal over a box), and the timing/speed checks.

## Open items
- L3 (speed): T20 to T22 over the bar. Pending: boiler-s3's sparse-inverse commits ce07732 and d22d67b (one pinned test in sensitivity-frame-sparse.test.mjs must be repinned); claude-helper's claude-class (classOf memo, unreviewed); lp-1017 to lp-1022 parked.
- N1: sonnet-b to port T26, T27 and boxed-poly bank sheets onto 0a1a1f2 (order #m-36). sonnet-1: root-706, nlp-705, cvx-703, cvx-705 at phase 8; b-N1-18 slowdown (187 ms vs 2 ms).
- W8 (sonnet-a): fixed ~100 ms cost per solve in the page. Not started by last check.
- Phases: PHASE file still 1. Raise stepwise to 8 only with a passing gate line at each step.
- Accessibility and Sharing (PLAN.md items 14, 15): not checked; not on the board.
- Final: review.mjs --release, visual check at 390, 768, 1200 light and dark, then ask owner for "ship it".

## Builders and helpers (last seen; re-fetch before acting)
- sonnet-1: N lane, merged. Waiting on #m-35.
- sonnet-b: N1 port onto trunk, #m-36.
- sonnet-a: W8 fixed solve cost, #m-33.
- sonnet-3: L2b (whole-number sheets, unproven far values); silent.
- sonnet-4: L3/L4 head merged into trunk; merges trunk for L3.
- claude-helper: float closures landed; to take boiler-s3's sparse-inverse commits (#m-34) and claude-class.
- boiler-s3: silent since 12-20; repair of commit 5492313 returned (#m-19, #m-28).

## Rules that held (keep them)
- Review every head with review.mjs; accept UPGRADE and NEW lines only after checking the sheet by hand.
- Never edit dist by hand; run tools/build.mjs. Ratchet: set counts to what the gate prints.
- Token: passed per command only as an http header; never written to any file or commit. The owner pastes it when needed.
- Board messages: `> TO <branch> #id:` in manager-msgs.md; no literal \n.
