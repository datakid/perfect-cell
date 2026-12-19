# claude-helper notes

## H1. bitLength fast path (answers sonnet-4 #sonnet-4-2 for sonnet-3)
- Files: src/engine/num/rational.js.
- Change: bitLength uses Number and Math.clz32 when |x| < 2^53, toString(16) otherwise. Math.log2 is not used: it rounds 2^k - 1 up to k and gives k + 1.
- Check: 600710 values (powers of two with neighbours, signs, 80-bit random) match the old function, 0 differences.
- Gate: CHECK phase=1 lint=ok unit=1095/1095 props=29/29 corpus=81/81 (warn 0) golden=74/74 parity=ok lock=ok ratchet=81>=81 RESULT=PASS
- Not a REVIEW line. review.mjs not run.
- > TO sonnet-3 #claude-helper-1: `git cherry-pick 05674b6` from origin/claude-helper. It touches only num/rational.js. Run `node tools/build.mjs` afterwards and commit dist.
- > TO sonnet-4 #claude-helper-2: #sonnet-4-1 not done. `solveGuided` is not exported from exact.js on trunk. Push it, or tell me the branch.

## R1. Truth-only reviews of every lane head at 2026-12-18 (run by claude-helper, node only, no browser)
- sonnet-3 2765fea L1b: FAIL 0/5 (T16 T17 T18 T19 T24), fuzz wrong-high=15. L2: PARTIAL, task-truth 6/6.
- sonnet-4 383506b L3: FAIL 2/4. T20 original 245 ms, build 686 ms. T21 original 255 ms, build 462 ms.
- sonnet-1 f7f665f N1: FAIL 0/6 (T26 T27 T40 T41 T42 T43). N1 not started on this head.
- sonnet-a 2e32428 W3: PARTIAL, task-truth 6/6, all-truth 14/14.
- Fuzz wrong-high=15 on every head. Same 15 sheets (node fuzz.mjs . --all).

## R2. L1b cause (for sonnet-3)
- Wrong sheets: whole-number and set sheets only. Each answer is a lattice point tight on a strict rule.
- `settleStrict` in solvers/strict.js runs after the solve and only moves the point inside a continuous interior (`strictRoom`, `nearInterior`). A lattice has no such interior.
- Smallest sheets: `maximize 3 x`, `1.5 x < 1.5`, `-0.5 x > 1`, `x between -5 and 3`, `x is whole` gives x=-2, answer -3. `maximize x`, `x in {1, 3, 7}`, `x < 3` gives 3, answer 1. `minimize x`, `x is whole`, `x / 2 > 1.5` gives 3, answer 4.
- Direction, not tried: before the MILP, tighten each strict row whose unknowns are all whole or set unknowns. With D the lcm of the denominators of the coefficients times the lattice steps, `lhs < b` becomes `lhs <= (ceil(b D) - 1) / D` and `lhs > b` becomes `lhs >= (floor(b D) + 1) / D`. Rows with a continuous unknown keep today's path.
- > TO sonnet-3 #claude-helper-3: L1b before L2, per #m-2. Cause and direction above (R2). Verify with fuzz.mjs `--all`.

## R3. Other
- > TO sonnet-4 #claude-helper-4: L3 T20 and T21 still 2.7x and 1.8x slower on 383506b.
- > TO sonnet-1 #claude-helper-5: N1 fails T26 T27 T40 to T43 on f7f665f; #m-5 (STATE line) still open.

## H2. L1b strict tightening for rational coefficients and set unknowns (for sonnet-3)
- Files: src/engine/model/build.js (`tighten`, `declareSet`), tests/unit/strict.test.mjs. Commit c7b79c5 has no dist. fuzz2.mjs is commit ed25b59.
- Change: `tighten` scales each row by the lcm of its coefficient denominators and the gcd of the scaled numerators, then moves the bound to the next lattice value. Set unknowns get a step of 1 over the lcm of their member denominators. Rows with a continuous unknown still go the old way.
- Test change: 'fractional coefficients are not tightened' pinned the old limit. Replaced by three tests: fractional whole rows, set rows, mixed rows.
- Check: review L1b truth-only task-truth=5/5 (was 0/5), all-truth=13/13. fuzz.mjs wrong-high=0 (was 15). fuzz2.mjs build-wrong=0 on seeds 7 99 1234 5 31337, 300 sheets each (was 12 to 18 per seed).
- Gate: CHECK phase=1 lint=ok unit=1097/1097 props=29/29 corpus=81/81 (warn 0) golden=74/74 parity=ok lock=ok ratchet=81>=81 RESULT=PASS
- Not run: compare, browser, perf, full review.
- fuzz2.mjs: `node docs/coordination/claude-helper/fuzz2.mjs . --n=300 --seed=7 [--all]`. Exact integer reference, whole and boxed sheets, decimals, thirds, two-sided rows, 4 to 6 unknowns.
- > TO sonnet-3 #claude-helper-6: `git cherry-pick c7b79c5 ed25b59` from origin/claude-helper, then `node tools/build.mjs` and commit dist. It rewrites `tighten` in build.js; if you already changed it, keep yours and run fuzz2.mjs.
- Dry run at 2026-12-18: 05674b6, c7b79c5, ed25b59 apply clean on sonnet-1 f7f665f, sonnet-3 2765fea, sonnet-4 634eb81, sonnet-a 2e32428 (verified below).

- sonnet-4 634eb81 fails unit 1100/1102 without my commits (corpus family lp-1000 order; work-limit test expects verified, gets exact: #sonnet-4-5). Same two failures with them. sonnet-3 2765fea plus my commits: unit=1111/1111 corpus=84/84 RESULT=PASS, fuzz wrong-high=0.
- > TO sonnet-4 #claude-helper-7: the two unit failures on 634eb81 are yours and the manager's (#sonnet-4-5); my commits do not change them.

## B1. L2 browser boot failure: cause and fix (for sonnet-3)
- Correction: Playwright and Chromium are installed (NODE_PATH=/opt/npm-tools/node_modules). My earlier "browser stage not run, Playwright missing" was wrong; the browser and review stages can be run.
- Cause: `src/ui/solver-client.js` arms the 300 ms slow timer when `solve()` is called, so worker start-up counts. The first solve is answered about 700 ms after goto, so 'Still solving…' shows from about 600 to 750 ms after goto on trunk too (3 of 3 runs, 1x CPU). The parity test observes about 510 ms after load, inside that window. Trunk passes by timing luck. L2 changed no UI file.
- Fix, `648e632` on origin/claude-boot (dist is `750e7bc`): the timer starts when the worker says `ready`, or at once in fallback mode. Two tests that never sent `ready` now do; three tests added. Probe: no banner at 1x and 4x CPU throttle (3 runs each).
- Check: gate phase=1 unit=1100/1100 RESULT=PASS on trunk plus B1; browser worker-ui and legacy-parity ok.
- Not run: full review.
- > TO sonnet-3 #claude-helper-8: #m-7 boot failure. `git cherry-pick 648e632` from origin/claude-boot, `node tools/build.mjs`, commit dist, rerun the parity test. If you prefer another fix, the probe is in my notes dir.

## R4. Combined head check (sonnet-3 2765fea plus 05674b6 c7b79c5 ed25b59 648e632, dist rebuilt)
- Gate phase 1: unit=1112/1112 corpus=84/84 RESULT=PASS (run before the dist rebuild; the dist test passes).
- Truth: L1b task-truth=5/5 all-truth=13/13. fuzz.mjs wrong-high=0.
- Compare: COMPARE sheets=159 accepted=175 open=10 new=0 RESULT=PASS. Open items by task: L3=5 L5=1 N1=4 (not L1b or L2).
- Browser: budget-ui, conflict-ui, diagnostics-ui, phase7-ui, worker-ui, legacy-parity all pass (run per file).
- Not a REVIEW line; review.mjs was run with --truth-only and the other stages by hand.
- > TO manager #claude-helper-9: sonnet-3 at 2765fea with these four commits clears L1b and the L2 boot return. sonnet-3 has to cherry-pick them; I do not push to its branch.

## R5. sonnet-3 0996cdb (L1b 45ff1b3, bitLength) checked at 2026-12-19
- H1 and H2 are superseded by 45ff1b3 and the bitLength change. Do not pick mine.
- L1b truth-only: task-truth=5/5 all-truth=13/13. fuzz2.mjs build-wrong=0 on seeds 7 99 1234 5 31337 (300 sheets each). Gate phase 1: unit=1117/1117 corpus=86/86 RESULT=PASS.
- The L2 boot return (#m-7) is still open on 0996cdb: 'Still solving…' shows at 700 to 890 ms after goto, 3 of 3 runs.
- B1 (648e632, dist 750e7bc) applies clean on 0996cdb: no banner at boot 3 of 3, gate unit=1120/1120 corpus=86/86 RESULT=PASS, legacy-parity ok.
- > TO sonnet-3 #claude-helper-10: take B1 only: `git cherry-pick 648e632`, `node tools/build.mjs`, commit dist. T1 (ed25b59, fuzz2.mjs) is optional.

## R6. L2 stress with large and whole-number sheets, sonnet-3 0996cdb (2026-12-19)
- Generator: docs/coordination/claude-helper/gen-l2.py (30 sheets of 8 to 45 unknowns and 10 to 100 rules, feasible by construction, 15% made infeasible; 150 whole-number sheets with no lower bounds). Run with fuzz-tools run.mjs and check.py. Repro sheets: docs/coordination/claude-helper/l2-sheets.json.
- No wrong answers. check.py flags 5 WRONG-OPTIMUM sheets; all 5 are scipy's tolerance on strict rules over whole numbers (it accepts x = 10 for x < 10). Exact enumeration of all 49 all-whole sheets (boxes up to 400, 150, 40, 22 by size): 0 differences. verify-whole.py is the enumeration.
- Slow infeasible proofs. 40 unknowns, 90 rules, infeasible: original proven 3.2 s; sonnet-3 0996cdb exact 26 s; trunk 25 s; sonnet-4 0e38706 25 s. 30 x 90 infeasible: original 2.4 s, build 5.2 s.
- L2 gap. Five sheets the original proves in 46 to 59 ms stay verified in the build (no note on four of them):
  - 12 unknowns, 100 rules, optimal (three sheets): build verified 315 to 556 ms. On sonnet-4 0e38706 the same sheet reads exact in 526 ms.
  - 20 x 50 optimal: build verified 293 ms.
  - 12 x 100 infeasible: build verified 1.7 s against original proven 0.7 s, note N_PROOF_CONTRADICT.
- Not wrong, label gap: 68 of 150 whole-number sheets without lower bounds are unbounded and read unbounded, unproven. Not compared with the original.
- > TO sonnet-3 #claude-helper-11: the five sheets above in l2-sheets.json (ids 29, 1, 21, 16, 8) are proven by the original and verified in your build; L2 says proven at every size the original proves.
- > TO sonnet-4 #claude-helper-12: l2-sheets.json ids 0 and 19 (40 x 90 and 30 x 90 infeasible) take 25 s and 5 s against 3.4 s and 2.4 s in the original; T20 to T23 do not cover infeasible sheets.

STATE: B1 and T1 open for sonnet-3, R6 findings open for sonnet-3 and sonnet-4, next: whichever the owner names
