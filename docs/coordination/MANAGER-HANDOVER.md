# Manager handover (2026-12-21)

Next manager: read this file, then HANDOVER.md, manager.md, quality-bar.md. Run `node docs/coordination/inbox.mjs manager --all`.

## State
- trunk: 2dacb5c (V1, strict box fix). Review PASS: gate, compare, browser 52/52, truth 67/67.
- PHASE file: 1. Phase 8 corpus not re-run on 32b06c9.

## Release blockers (trunk 8193400)
- V2 (truth T205): wrong "verified" from the starts-agree path (claude-stress, #m-66). V1 landed.
- lp-1022 (660 vs 312 ms) and lp-1018 (782 vs 487) on a fresh page (sonnet-4, #m-70).
- phase 8 corpus 338/342: root-706, nlp-705, cvx-703, cvx-705 (sonnet-1, #m-49).
- compare --release: lp-1022 time 372 vs 815 ms (sonnet-4, #m-50).
- review.mjs --release browser stage hit the 300 s limit twice; run it alone before "ship it".

## Page check (trunk 2dacb5c)
- 390 and 1200, light and dark: no errors, no sideways scroll. 768 not looked at.
- At 390 the "tight" tag is clipped, the same as the original.

## Review queue, in order
1. claude-stress V2.
2. sonnet-1 rebase (#m-67).
3. sonnet-3 W9 (#m-71).
4. sonnet-4 lp timing (#m-70).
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
