# Manager handover (2026-12-21)

Next manager: read this file, then HANDOVER.md, manager.md, quality-bar.md. Run `node docs/coordination/inbox.mjs manager --all`.

## State
- trunk: fe6f8d7 (adds sonnet-4 f1050ab, claude-cert a7af7ba). Review: gate ok, compare ok, browser 52/52, truth 62/63 (T21 page time; T20 passed this run, borderline).
- PHASE file: 1. Phase 8 corpus not re-run on 32b06c9.

## Review queue, in order
1. claude-reuse b58617c.
2. claude-price 2d40e14 (certify.js: take its version over a7af7ba).
3. sonnet-3 after its merge (#m-39).

## Open
- L3: T20, T21 page time (W8, sonnet-a). Boxed 2-unknown speed (#m-41).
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
