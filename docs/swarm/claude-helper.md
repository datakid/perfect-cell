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

STATE: #m-8 closed, head 5c0c69d plus this file, next: a task for sonnet-a from the board, or the owner's pick
