# Manager handover (2026-12-21)

Next manager: read this file, then HANDOVER.md, manager.md, quality-bar.md. Run `node docs/coordination/inbox.mjs manager --all`.

## State
- trunk: c62d263 (adds claude-v3, claude-5m, claude-v4). Release check on GitHub (run 51615328192) PASS: compare open=0, browser 62/62, truth 70/70. main untouched, PHASE still 1.
- PHASE file: 1. Phase 8 corpus not re-run on 32b06c9.

## Before "ship it"
- Currency followed by m reads as metres (sonnet-1, #m-83).
- At ship: set PHASE to 8, merge trunk to main.

## Release check
- node tools/release-check.mjs <branch> runs the full release review on GitHub in about 10 minutes.

## Page check (trunk 2dacb5c)
- 390 and 1200, light and dark: no errors, no sideways scroll. 768 not looked at.
- At 390 the "tight" tag is clipped, the same as the original.

## Team
- Stay: claude-stress and the manager. Everyone else has handed over or stopped.
- Large sheets slower than the original (claude-stress, #m-100, #m-103; truth T208 to T210). Tiny quartic "enclosed" (T211, #claude-stress-14).

## Review queue
Empty.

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
