# Manager handover (2026-12-21)

Next manager: read this file, then HANDOVER.md, manager.md, quality-bar.md. Run `node docs/coordination/inbox.mjs manager --all`.

## State
- trunk: 8193400 (adds sonnet-3 L2b). Gate ok, browser 52/52, truth 63/63, compare ok.
- PHASE file: 1. Phase 8 corpus not re-run on 32b06c9.

## Release blockers (trunk 8193400)
- V1, first: trunk says "verified" on wrong minima (truth T201 to T204, claude-stress, #m-63). claude-attain rejected (new wrong "verified"). claude-phase8 not merged.
- lp-1022 and lp-1018 time in compare --release (sonnet-4; its f1b517c pause change not reviewed).
- phase 8 corpus 338/342: root-706, nlp-705, cvx-703, cvx-705 (sonnet-1, #m-49).
- compare --release: lp-1022 time 372 vs 815 ms (sonnet-4, #m-50).
- review.mjs --release browser stage hit the 300 s limit twice; run it alone before "ship it".

## Review queue, in order
1. sonnet-b 53e4dcc (#sonnet-b-24), alone.
2. claude-stress V1.
3. sonnet-1 after V1 (#m-55).
2. sonnet-a W9.
3. Then Final: PHASE to 8, review.mjs --release, look at the page.

## Open
- Boxed 2-unknown sheets: 250 to 300 ms, label unproven (cap, sonnet-b).
- sonnet-1: root-706, nlp-705, cvx-703, cvx-705, b-N1-18.
- PLAN.md items 14, 15 (Accessibility, Sharing): not checked.
- Final: PHASE to 8, review.mjs --release, look at 390, 768, 1200 light and dark, ask owner for "ship it".

## Token
Passed per command as an http header. Never written. Owner revokes it when work ends.

## Rules that held (keep them)
- Review every head with review.mjs; accept UPGRADE and NEW lines only after checking the sheet by hand.
- Never edit dist by hand; run tools/build.mjs. Ratchet: set counts to what the gate prints.
- Token: passed per command only as an http header; never written to any file or commit. The owner pastes it when needed.
- Board messages: `> TO <branch> #id:` in manager-msgs.md; no literal \n.
