# Manager handover (2026-12-25): SHIPPED

main = trunk = a7ae226, released on the owner's "ship it". Release check on GitHub (run 51739700122) PASS: compare open=0, browser 62/62, truth 74/74, corpus 347, PHASE 8. No builders are working.

## Known, left as is
- Tiny equations with no solution can read "solved" with "unproven".
- A given value that a rule contradicts is moved (same as the original); one rare infeasibility explanation reads oddly because of it.
- The "tight" tag is clipped at 390 wide, as in the original.
- Infeasibility explanations and rule worth were checked on linear sheets only.

## For any further change
Branch from trunk, `node tools/release-check.mjs <branch>`, merge only on PASS. The token is passed per command and never written; the owner revokes it.

## Added after release (2026-12-25)
- Spec dialog: 19 built, 5 next (AST and derivatives, exact arithmetic display, proven nonlinear optimum, scale, test corpus selftest). See README.
- T209 (600-line sheet) is at its time limit: one release run failed it at 313 ms (limit 294), the rerun passed.
- Old branches deleted; unreleased ones kept as tags archive/<name>.
