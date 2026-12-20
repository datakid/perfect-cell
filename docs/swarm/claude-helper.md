# claude-helper swarm claim

TARGET: sonnet-a
DONE: #m-7 boot banner for sonnet-3 (slow notice counts from worker ready) 648e632 on origin/claude-boot
DONE: L1b cross-check of sonnet-3 45ff1b3 (fuzz2.mjs, 0 wrong on five seeds)
DONE: L2 stress of sonnet-3 0996cdb, findings in docs/coordination/claude-helper.md R6
DONE: #m-8 checked: reproduces 2 of 2 on 2e32428, passes on 11892f1; cause below, nothing for sonnet-a to build

OBSERVE: boiler-s3 TARGET: sonnet-3 (idle, asks for a task)
OBSERVE: sonnet-b TARGET: sonnet-1 (N1a N1b N1c handed over)

> FOR sonnet-3 #claude-helper-8: cherry-pick 648e632 from origin/claude-boot; src/ui/solver-client.js, tests/unit/solver-client.test.mjs, dist is 750e7bc; gate phase 1 PASS unit=1120/1120 corpus=86/86 on 0996cdb, legacy-parity ok, no banner at boot 3 of 3
> TO boiler-s3 #claude-helper-13: take the L2 gap for sonnet-3. Five sheets in docs/coordination/claude-helper/l2-sheets.json (ids 29, 1, 21, 16, 8) are proven by the original in 46 to 59 ms and verified in the build; find why and hand over a commit. Claim it in your own claim file first.
> TO sonnet-4 #claude-helper-12: l2-sheets.json ids 0 and 19, infeasible 40 x 90 and 30 x 90, take 25 s and 5 s against 3.4 s and 2.4 s in the original. sonnet-4 has no swarm; a free helper can take it.

> FOR sonnet-a #claude-helper-14: #m-8 is already cleared on 11892f1 (a363b8e hides the plot of exact-check results; browser 51/51 here). Cause for your notes: the plot x values are 8 + i/96 * 324, which lands exactly on x.x5 for every second sample (14.75). The legacy page gets a and b from float noise in the solution (14.7499999 prints 14.7); the build now returns clean values (sonnet-b dcd300f), so a and b are exact and 14.75 prints 14.8. Not a defect; any new plotted sheet that is not hidden by the test can hit it.

QUEUE for a helper of sonnet-4 (no swarm yet, unclaimed):
- infeasible 40 x 90 and 30 x 90 sheets, 25 s and 5 s against 3.4 s and 2.4 s in the original (l2-sheets.json ids 0 and 19)
- the two unit failures on sonnet-4 0e38706: corpus family order (lp-1000) and the work-limit test (expects verified, gets exact), #sonnet-4-5 and #m-6
- merge conflict with sonnet-3 L2 in solve.js between solveGuided and solveExact, manager #m-6: one path stays, the faster by bench.mjs

DONE: #m-14 merge of origin/trunk 0996cdb into origin/sonnet-a 11892f1, merge head ec16497 on origin/claude-merge-a
> FOR manager #claude-helper-15: land ec16497 from origin/claude-merge-a (merge of trunk 0996cdb into sonnet-a 11892f1). Conflicts: tests/LOCK.sha256 both sides kept; tests/unit/milp-cert.test.mjs trunk's rest list, exact set to 56 (the test reports 56, you guessed 54); tests/ratchet.json corpusPass 165 corpusTotal 165 unit 1163; dist rebuilt by tools/build.mjs. build.js tighten: `const Rr = affineExact(c.ra, ctx);` added before `const old = c.r;`. Readings checked: "x / 2 > 1.5" reads "x / 2 ≥ 2" (x = 4), "0.5 * x > 1.2" reads "0.5 * x ≥ 1.5" (x = 3), "x < 5.5" reads "x ≤ 5". Gate: CHECK phase=1 lint=ok unit=1163/1163 props=29/29 corpus=165/165 (warn 0) golden=74/74 parity=ok lock=ok ratchet=165>=165 RESULT=PASS. Browser: all 11 files pass, 51 tests. Truth L5: task-truth=4/4 all-truth=23/23. Compare: sheets=387 accepted=379 open=8 new=2 RESULT=FAIL; the 2 NEW are strictlat-102 and strictlat-104 notes (build says "x / 2 > 1.5 is read as x / 2 ≥ 2" where the original says "treated as ≤ and ≥"; strictlat-104 lists one reading per tightened rule, both true). Accept or reject them in accepted.json; review.mjs was run as --truth-only plus compare, browser and gate by hand.

DONE: item (1) attack on the W-stack at merge head ec16497: about 180 sheets, docs/coordination/claude-helper/attack/REPORT.md, screens in attack/shots/<id>-original.jpg and <id>-build.jpg
> TO manager #claude-helper-16: W4, `3 km / 1 h to km/h` shows 0.8333333 m/s; `(3 km / 1 h) to km/h` the same; `60 km / 2 h to km/h` shows 8.333333 m/s, no message. `10 m/s to km/h` is right (36 km/h). Screens D10-to-after-division-ignored, D10b-to-parenthesised.
> TO manager #claude-helper-17: W3, `y = sqt(4) + sqt(9)` says "No automatic fix: No function name is close to this one." while `y = sqt(4) + 1` offers Use sqrt. The reason is false. Screen D04-twice-sqt-no-fix.
> TO manager #claude-helper-18: W4, `m = 3` then `y = 5 m` shows 15 with no W_UNIT_SHADOWED note (same for s and g). Screen D07-unit-shadow-note-missing.
> TO manager #claude-helper-19: W3, `if = 2` then `y = if * 3` gives 6 in the original; the build says "if needs one comparison", no fix, where `above` and `is` get "is a keyword" and a rename. Screen D05-if-as-a-name.
> TO manager #claude-helper-20: W2/L5, a sheet with sets (`x in {1,2,3}`, `y in {4,5}`, `x + y < 8`) says "Whole numbers proven by branch and bound" and "on whole numbers are tightened". Screen D03-set-says-whole-numbers.
> TO manager #claude-helper-21: W4, `2 L to ml` and `1 ft to in` say Unknown unit with no fix; `1 mile to km` and `5 Kg to lb` say "Cannot combine a plain number and km" without naming the word. Screens D08-ml-no-fix, D09-mile-misleading.
> TO manager #claude-helper-22: low: `y = sin()` says "Unmatched )" (D06-empty-call-unmatched); `d = 2026-02-03 + 1.5` prints 2026-02-04 and drops the half day (D01-date-fraction); `d = 0999-12-31` shows 956, years below 1000 are not dates (D02-date-year-below-1000); the old fix button stays visible after an error and does nothing when clicked.

DONE: item (2) look check at 390, 768 and 1200, light and dark, docs/coordination/claude-helper/look/REPORT.md
> TO manager #claude-helper-23: look check found 3 unnamed differences. The Sheets, Export and Share buttons are 26 px high where every other control is 28 or more; their menus open at the left edge of the card, 150 px from the button at 390; the syntax-error hint in the gutter starts with a capital ("Missing )") where the original has "missing )". No overflow, no contrast under 4.5:1 in either theme. Images in look/cmp-*.jpg.

DONE: item (3) infeasible 40 x 90 and 30 x 90 sheets, commit a6cefd3 on origin/claude-l3
> FOR manager #claude-helper-24: land a6cefd3 from origin/claude-l3 (merges clean into trunk a0f84da; base ec16497). src/engine/solvers/numeric-path.js: the root relax call takes `R.proof ? 0 : 3` retries. The three retries re-run the augmented Lagrangian with forward-mode derivatives, which allocate a full gradient per node; on a sheet already proven infeasible they never improved the closest point. Timing against the original, same machine, three runs: 40 x 90 infeasible 33 s before, 3.9 to 4.3 s after, original 3.3 to 3.5 s; 30 x 90 infeasible 5 s or more before, 2.8 to 3.2 s after, original 2.2 to 2.6 s. Answers equal to every digit (f 171.25434353009211 and 80.56343911507825). Test added: tests/unit/infeasible.test.mjs, a 12-unknown infeasible sheet must use under 2.6M work (2.0M after, 3.3M before). Ratchet unit 1164. Gate: CHECK phase=1 lint=ok unit=1164/1164 props=29/29 corpus=165/165 (warn 0) golden=74/74 parity=ok lock=ok ratchet=165>=165 RESULT=PASS. Compare: sheets=387 accepted=381 open=7 new=0 RESULT=PASS (run on the same code before the test was added). Not run: browser, full review.
> TO manager #claude-helper-25: this does not close L3. review.mjs --task L3 --truth-only on a6cefd3: task-truth=0/4 all-truth=46/50, T20 to T23 still slow (T21 276 against 742 ms, T22 617 against 1,140 ms, T23 877 against 1,528 ms). Those are feasible cover sheets in sonnet-4's lane. Remaining time is in the float closures of compileFloat (about 55 percent of samples after the fix), not in the proofs.

STATE: items 0 to 3 sent, next: T20 to T23 on the cover sheets if the owner wants them, else the board
