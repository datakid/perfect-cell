# Manager handover (2026-12-21)

Next manager: read this file, then HANDOVER.md, manager.md, quality-bar.md. Run `node docs/coordination/inbox.mjs manager --all`.

## State
- trunk: 32b06c9 (adds claude-sparse aa1bb0b, claude-class 30f60dd to 0a1a1f2). main untouched.
- Review of 32b06c9: gate ok, compare ok, browser 51/51, truth 59/63. Failing: T21, T22 (time), T26, T27 (N1).
- PHASE file: 1. Phase 8 corpus not re-run on 32b06c9.

## Review queue, in order
1. sonnet-3 c0c64e7 (L2b). Its notes: needs 3 sheets accepted in accepted.json (wholefree-100 to 102).
2. sonnet-a d209785 (D03) and W7 rows defect-703 to 706.
3. sonnet-b: port of T26, T27 (#m-36). Not started at last check.

## Open
- L3: T21, T22. W8 not started in code.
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
