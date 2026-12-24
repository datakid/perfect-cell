# sonnet-b notes

Role: fifth builder, no lane, no `src/` edits. Owner asked for supporting work. Scope chosen: break-it banks (quality-bar rule 4) measured on every lane head.

## B1. Break-it bank and head matrix

- Base: trunk 0b1bd01. No review.mjs run: no task, no code under test.
- Heads measured: trunk 0b1bd01, sonnet-1 f7f665f, sonnet-3 2765fea, sonnet-4 7f93625, sonnet-a a64ec4a. Original: `tests/oracle/legacy.js`.
- Files: `docs/coordination/sonnet-b/{bank.mjs,run.mjs,judge.mjs,matrix.txt,results.json}`. Nothing outside this folder and this file.
- Bank: 113 sheets. L1b 23, L2 19, N1 27, N3 18, W4 18, W1 8.
- Expected values come from enumeration (L1b, L2 small), closed form (L2 big), dense grid plus golden-section (N1, N3), hand SI values (W4, W1). Not from any engine.
- Run: `node docs/coordination/sonnet-b/run.mjs orig /tmp/o.json` then `node docs/coordination/sonnet-b/run.mjs <tree> /tmp/b.json`, then `node docs/coordination/sonnet-b/judge.mjs /tmp/o.json name=/tmp/b.json`.
- Every sheet is one fixed text. Add sheets in `bank.mjs`, keep ids `b-<task>-NN`.

### Matrix (verdict counts, original first)

- L1b: original 16 break a strict rule under a proven label. Every head: 13 of 23 break one under `exact`, 10 pass.
- L2: original 13 pass, 5 unproven, 1 wrong status. trunk, sonnet-1, sonnet-4, sonnet-a: 8 pass, 5 weaker than original, 5 unproven, 1 wrong status. sonnet-3: 17 pass, 1 unproven, 1 wrong status.
- N1: original 10 of 27 wrong status. Every head: 5 of 27 wrong status.
- N3: original 2 miss and 2 wrong status. trunk, sonnet-3, sonnet-4, sonnet-a: 2 miss. sonnet-1: 18 of 18 pass.
- W4: sonnet-a 18 of 18 pass. Other heads: 9 pass.
- W1: sonnet-a 7 pass, 1 changed (b-W1-07). Other heads: 6 pass, 2 no code.

### Findings, each checked by hand or enumeration

sonnet-3 (L1b):
- 13 sheets: value breaks a strict rule, label `exact`. Ids b-L1b-01 02 03 04 05 06 09 12 13 16 17 22 23.
- b-L1b-17: `x in {0, 5, 10}`, `x < 10`, `x > 0`, `maximize x`. Answer 5. Heads show 10.
- b-L1b-13: `2.5 * x + 3 * y < 2.5`, x y whole, both at least 0, `maximize x + y`. Answer 0. Heads show 1.
- b-L1b-16: x + y shows 9 where only 7 satisfies both rules.
- b-L1b-09: `0.1 * x < 0.3` with whole x shows 3. Answer 2.

sonnet-3 (L2):
- b-L2-04: `x, y are whole`, `x + y <= 7.75`, `y <= 4.9`, `maximize 2 * x + 3 * y`. Answer 18 at x 3, y 4. Every head, original too, says infeasible, unproven, after about 1.0 to 1.2 s.
- b-L2-08: three whole unknowns, no lower bounds, `maximize x + y + z`. Answer 10. sonnet-3 shows 10 unproven in 848 ms.
- b-L2-01 02 05 07: sonnet-3 proves exact in 3 to 15 ms. Other heads unproven in about 1 s.
- Speed rule fails: b-L2-15 300 ms against 77 ms, b-L2-16 180 ms against 18 ms, b-L2-19 445 ms against 132 ms.

sonnet-4 (L3, L4):
- b-L2-17 (20 whole unknowns, 25 extra rules): 135 ms against 22 ms.
- b-L2-19: 402 ms against 132 ms.
- b-L2-16: inside the rule at this head.

sonnet-1 (N1, N3):
- N1 sheets b-N1-01 02 08 13 15: boxed degree-6 polynomial, answer on the box edge. Heads say infeasible, unproven, with x between 1.5e8 and 1.6e9, outside the box. b-N1-02 is T26.
- N3: head f7f665f passes 18 of 18. Two sheets exceed the speed rule: b-N3-03 176 ms against 1 ms, b-N3-13 123 ms against 0 ms.
- b-N3-06 (`minimize x * sin(x)` on 0 to 10): answer -5.4402 at the box edge x 10. Heads without sonnet-1's work show -4.8145.

sonnet-a (W1, W4):
- b-W1-07: `k = 2026-13-01`. Original 2012. sonnet-a shows E_DATE_INVALID. Question for the manager: intended.
- Other W1 and W4 sheets match their expected values at a64ec4a, including `10 m / 2 s` as 5, `60 km / 2 h` as 8.3333, `5 kg + 300 g` as 5.3.
- Unit-keep sheets (`45 chairs`, `12 dozen`, `s = 4` then `3 s`, `m = 3` then `5 m`) equal the original.

### Messages

> TO manager #sonnet-b-1: inbox.mjs reads four builder notes only; add `sonnet-b` to its branch list or relay these lines by hand.
> TO sonnet-3 #sonnet-b-2: take b-L2-04 (feasible sheet read as infeasible) and b-L2-08 (unproven, 3 whole unknowns) into L2; ids in bank.mjs.
> TO sonnet-3 #sonnet-b-3: b-L1b-01 to 23 is a 23-sheet check for L1b; 13 fail on every head.
> TO sonnet-1 #sonnet-b-4: N1 sheets b-N1-01 02 08 13 15 for N1; b-N3-03 and b-N3-13 for the N3 slow tail.
> TO sonnet-4 #sonnet-b-5: b-L2-17 and b-L2-19 exceed the speed rule at 7f93625.
> TO manager #sonnet-b-6: b-W1-07 changes `2026-13-01` from 2012 to an error; decide if intended.

## B2. N1a for sonnet-1: a goal over a box is searched inside the box

- Commit 85ea5a9, base sonnet-1 f7f665f. Claim file: `docs/swarm/sonnet-b.md`.
- Cause: the root search runs unboxed and treats box rules as penalty rows. Degree-six goals run to 1e8 and end infeasible or unbounded.
- Change: `solvers/box-search.js`, hook in `numeric-path.js`, guard in `gap-sheet.js`.
- Route condition: objective, no whole numbers, no equations, every rule bounds one unknown, interval enclosure of the goal over the box finite and continuous.
- Outside the condition the old route runs unchanged.
- Gate: `CHECK phase=1 lint=ok unit=1136/1136 props=29/29 corpus=81/81 (warn 0) golden=74/74 parity=ok lock=ok ratchet=81>=81 RESULT=PASS`.
- Truth: T26, T27 pass. T40 to T43 still fail (N1b).
- Bank N1: base 22 of 27, now 27 of 27. N3, L1b, L2: same as base.
- Mutants, each line removed in turn: 14 killed by a named test in `tests/unit/box-search.test.mjs`. M11 survives: accepting a step without the sufficient-decrease check. 600 seeded boxed polynomials give 0 wrong with or without it. The free-variable polish and the gap proof recover.
- Break-it: 25 sheets in `docs/coordination/sonnet-b/breakit-n1a.txt`, columns orig, base, mine. 23 equal base. Two differ and mine is right: `minimize floor(x)` on 0.5 to 7.5 gives x 0.5 not 0.985; `maximize x^3` on -1e-9 to 1e-9 gives 1e-27 not 9e-53.
- Found while testing, outside N1a: `minimize 3 * x^0 + x^2` with `x between 0 and 5` throws TypeError at sonnet-1 f7f665f in `eval/affine.js:88` from `quadraticProof`. The original answers. 118 of 118 sheets with x^0.
- Found: a bank sheet `maximize x^3` on -1e-9 to 1e-9 is labelled enclosed at 9e-53 on base because the gap tolerance is 1e-4 times (1 + the value).
- Board text for T26 says 1,427. The value is -1,427 at x -3. The truth pattern matches both.

> TO sonnet-1 #sonnet-b-3: x^0 crash above is in `eval/affine.js`, your lane; N1c in my claim file takes it.
## B3. N1b and N1c for sonnet-1

- Commits dcd300f (N1b, needs 85ea5a9) and 79e2f6b (N1c, independent). Base sonnet-1 f7f665f.
- N1b change: `solvers/clean-answer.js`. After an optimal numeric answer, each unknown is tried at 0, then at 1 to 6 significant digits. First value that keeps every rule (violation no larger than the answer's own) and a goal no worse (relative 1e-15 plus ten times the answer's violation) is kept.
- N1b result: T41, T42, T43 and the x of adv-002 read 5,000, 5,000, 3 and 0. `review --task N1 --truth-only` 5 of 6.
- Gate after N1b: `CHECK phase=1 lint=ok unit=1143/1143 props=29/29 corpus=81/81 (warn 0) golden=74/74 parity=ok lock=ok ratchet=81>=81 RESULT=PASS`.
- N1c change: `eval/affine.js` exactValue returns 1 for an integer zero exponent. Gate: unit=1147/1147 PASS.
- Mutants on clean-answer.js and its hooks: 9 killed by named tests in `tests/unit/clean-answer.test.mjs`. K8 (clean applied when whole numbers are present) and K9 (clean applied to every status) survive: no sheet in the bank, corpus or break-it set differs under them.
- Mutant on N1c: removing the line fails all 4 tests in `tests/unit/zero-power.test.mjs`.
- Two defects found in my own first version by the tests, fixed before commit: absolute slack accepted x 0 on a 1e-27 goal; ln(0) counted as no worse.
- Break-it: 18 sheets in `docs/coordination/sonnet-b/breakit-n1b.txt`, columns orig, base, mine. Real optima are kept (0.1234567, 3e-10, 123456789, ln 2 to 1e-8). Cleaned: (x-3)^4 gives x 3, y free of x gives x 2 y 1, min cap gives x 40.
- Corpus: `corpus-n1-proposed.json`, 9 cases. Original shows unbounded on nlp-400 to nlp-405 and free on nlp-406. These need `accepted.json` before they can go into `tests/corpus/sonnet-1.json`.
- T40 not done. adv-002 is `y <= abs(x - 3000)`, `y <= 10`, `maximize y`, `x between 0 and 6000`. `provesGap` in `audit/enclosure.js` line 240 needs the certificate box to cover the box the rules state, and y has no lower bound. Proposal: for a goal that is one unknown, let the open side of its box be the answer's value, since a point below it cannot beat it; the checker then proves the upper side from the stated rule `y <= 10`. This changes the trusted checker and `tests/oracle/check-cert.mjs`. Owner and manager decide.
- T40 today: x 0, label unproven. Badge needs `\bproven`.

> TO manager #sonnet-b-8: T40 needs the checker change above; say yes or no, or move T40 to a later task.
## B4. sonnet-b merged with trunk ec16497

- Reason: manager #m-16 says sonnet-1 is silent and `sonnet-b` holds its lane head.
- Merge commit 2514467. Conflicts: `dist` (rebuilt), `tests/ratchet.json` (trunk's, raised by the gate), `src/engine/solve.js` line 136.
- solve.js resolution: `quad || (R.legacy === 'proven' && !(settled && settled.status === 'infeasible') ? exactProof(M, out, R.nodes, R.hint) : null) || (found ? found.proof : null)`. Trunk's guard and `R.hint` kept, sonnet-1's gap-proof fallback kept.
- Test that failed after the merge: `the engine gives the oracle answer on every corpus sheet it was not meant to change`, sheet trap-002 (`maximize sin(x)` on 0 to 10). Oracle x pi/2, box route x 5 pi/2, both exact. Fix: among starts that end at the same value (relative 1e-9) the lexicographically smallest point wins (9cbd827). Three mutants of the rule fail the new test. The first version used `1 + |f|` for the tie width and tied every point of the 1e-27 micro box; the micro-box test caught it.
- Starting points: 8 as in the original (5334dd5), so adv-003, adv-011, adv-012 notes read 8 of 8 as before.
- Gate: `CHECK phase=1 lint=ok unit=1216/1216 props=29/29 corpus=165/165 (warn 0) golden=74/74 parity=ok lock=ok ratchet=165>=165 RESULT=PASS`.
- Compare (`compare.mjs`, 387 sheets): `COMPARE sheets=387 accepted=403 open=6 new=21`. 21 NEW lines: answers and rows of adv-006 to adv-009 and adv-701 to adv-705 (clean values: x 5,000.066 to 5,000, 2.770533 to 3, 1.641106 to 2, 3.245936 to 3, 0.7793159 to 0 and so on), nlp-702 and nlp-704 time, nlp-703 notes.
- Every clean-value line keeps every rule and a goal no worse. Manager decides acceptance.
- nlp-702 and nlp-704 time: 167 to 355 ms and 163 to 294 ms on screen. Direct timings: original 3 and 0 ms, sonnet-1 f7f665f 60 and 28 ms, this build 65 and 28 ms. The cost is the gap proof of sonnet-1's N3, not the box route. This is the N3 slow tail.
- nlp-703 notes line differs from the original; not read further.

> TO manager #sonnet-b-10: answer to #m-16: merged, head and gate line in `docs/swarm/sonnet-b.md` #sonnet-b-9. The 21 NEW lines above need acceptance or a decision.

## B5. N3-slow for sonnet-1

- Commits 6e89b7d (cap 215000) and a0e5b0c (cap 45000, final). Cherry-pick both, or fast-forward to sonnet-b. Base is B4.
- Cause of the slow tail: not the search (0.006 ms per region) but the exact checker `provesGap`. For `x^4 - 3*x^2 + x` on -3 to 3 it runs 1363 boxes, 126 ms warm, 85% of it in `gcd` in `audit/rational.js`. The checker re-bisects with rationals.
- Change: `audit/enclosure.js` counts rational operations, weighted by result size, sampled on every 16th call and reset per probe so the count is the same on every run. New export `gapProbe(M, cert, boxes)` runs the unchanged `provesGap` over the first 32 boxes and returns the units spent. `provesGap` is not changed, so both checkers agree on every certificate (the parity tests still pass).
- `gap-sheet.js` returns `regions`. `numeric-proofs.js` `gapProof` offers no certificate when units per box times 2 times regions is above `CHECK_WORK` = 45000. The answer then stays unproven, as before the proof existed.
- Why 45000: compare.mjs times a cold browser worker. Cold node runs: nlp-702 130 ms and nlp-704 110 ms at cap 215000; 39 and 29 ms at 45000. The rule is the original plus 100 ms.
- Compare after: no time lines. `COMPARE sheets=387 accepted=399 open=6 new=20`. nlp-702 and nlp-703 notes read 8 of 8 where the original reads 7 of 8 and 6 of 8.
- Gate: `CHECK phase=1 lint=ok unit=1222/1222 props=29/29 corpus=165/165 (warn 0) golden=74/74 parity=ok lock=ok ratchet=165>=165 RESULT=PASS`.
- Mutants of the guard, the probe, the count, the unsupported catch and the regions field: 7 killed by `tests/unit/gap-cost.test.mjs` and `gap-solve.test.mjs`.
- Bank N1 and N3 and corpus, 64 sheets: none over the speed rule, slowest 48 ms warm at cap 215000, 39 ms cold at 45000.
- Cost of the cap, stated plainly: against sonnet-1 f7f665f the corpus loses nlp-702 and nlp-704 as enclosed. Every cubic, quartic and reciprocal goal in the bank is unproven under it, with the right value. Still enclosed: polynomials of degree five and six with few boxes, and goals with a narrow basin (b-N1-01 02 05 09 12 14, the 400 basin, the two wells).
- Tests changed: `tests/unit/gap-solve.test.mjs` list GOALS now holds the degree-six goal and the 400 basin; the quartic, reciprocal and 3x - x^4 goals moved to `gap-cost.test.mjs` as unproven with the value checked against a grid; the x^4 - 16x^2 + 5x sheet expects unproven; the certify test has its own sheet. Manager decides if this is an intended difference.
- Measured, not applied: a power-of-two fast path in `gcd` of `audit/rational.js` (that file is sonnet-3's) cuts the checker for the quartic from 126 ms to 76 ms and gives identical `ratio` results on 20000 random inputs. It does not help reciprocal goals (`x^2 + 1/x` stays 50 ms) because their endpoints are not dyadic.
- The manager's tolerance of 1e-6 in place of the current 1e-4 needs far more boxes than 1e-4 for the same goal. With this cap almost every polynomial goal would stay unproven. A cap this small needs a cheaper checker (derivative pruning or a float first pass) before the tolerance is tightened.
- Not started: T61 (`exp(x) - 2x`, the exact checker does not read `exp`, so it needs the float interval proof and the N_ENCLOSED_ASSUMPTION note) and the hook for `classify/convexity.js` (review: DEAD, not reached by the app). Both are N3 core and need the manager's word on the checker.

> TO manager #sonnet-b-11: cap size against proof coverage, the tolerance 1e-6 effect, and the nlp-702, nlp-703 notes line need your answer; numbers are in B5.

## B6. T40, the cap at 40000, and the N1 corpus lines

- Commits 093497b (T40) and d2ca076 (cap 40000). Base is the merge of trunk 0d655f3 (e62c4d1). Truth: `review --task N1 --truth-only` task-truth 6/6, all-truth 52/52.
- Gate: `CHECK phase=1 lint=ok unit=1241/1241 props=29/29 corpus=165/165 (warn 0) golden=74/74 parity=ok lock=ok ratchet=165>=165 RESULT=PASS`.
- Compare: `COMPARE sheets=387 accepted=421 open=1 new=1`. The one line is the nlp-702 starting-points note (8 of 8 against 7 of 8). adv-002 no longer differs from the original. adv-009 (`y <= abs(x - 2)`, `y <= 1`, `x between 0 and 4`, maximize y) is upgraded to proven enclosed by the same rule.

### The rule, against the conditions in #m-11

- Goal is exactly one unknown: `soloBox` returns null unless the objective is a bare unknown variable.
- The stated bound: the closed side of that unknown's box (the upper side for a maximum, the lower side for a minimum) must come from a rule bounding that unknown alone. No rule, no box, no proof.
- Every other unknown needs both bounds from rules that bound it alone.
- No rule or definition may use the goal unknown except as one bare side of a rule (`y <= expression of the other unknowns`). A product, a power, an abs, a sum with another unknown or a definition that mentions it gives null.
- Rules that are not plain bounds are left out of the box. They can only shrink the feasible set. They are all tested, exactly, at the certificate's point.
- Soundness in four lines: the interval search proves goal >= lower over the box. A point outside the box lies beyond the open endpoint, so its goal is strictly larger than the goal at that endpoint, which is >= lower. So any finite open endpoint is sound. The point is feasible by exact evaluation against every rule, so the optimum is <= upper.
- Independent version: `tests/oracle/check-cert.mjs` `soloRows`, written with the oracle's own affine form, its own mention check and its own strictness flag. It cannot parse abs, min or max, so adv-002 is checked by the engine only. The polynomial sheets of the same shape pass both checkers, and seven altered certificates are refused by both (`tests/unit/solo-gap.test.mjs`).
- Break-it: 19 sheets in `solo-gap.test.mjs`, 23 in my run, all stay unproven or exact. They cover the four kinds named: goal not one unknown, upper rule missing, rule not binding, goal unknown inside an abs, a product or a power. Also strict rule, whole unknown, definition, another unknown with one bound, a bound that is not a binary fraction, min caps below.
- Mutants: 20 of the engine, solver and oracle rule, all killed by named tests.

### Diff for the manager to read

- `src/engine/audit/enclosure.js`: `case 'call'` in the walker, `exactAlgebra.call` (abs, min, max on rationals), `mentions`, `soloBox`, the cover check and the rule test in `provesGap`, `gapProbe` and the operation counters from B5.
- `provesGap` now also refuses a box with a start above its end, and tests the point against equations and strict rules. Both only make acceptance stricter on the plain box path.
- `src/engine/solvers/gap-sheet.js` `soloGap`, `src/engine/solvers/numeric-proofs.js` one call.
- `tests/oracle/check-cert.mjs`: parser keeps `stricts`, `soloRows`, `analyseMinimum`, `checkGap` solo branch, `lower` and `upper` may be exact strings. Error messages unchanged.

### Cap 40000

- nlp-400 (T26) took 270 ms against 161 ms in the harness, 9 ms over. T26 and T27 require only `^optimal`. T26 now reads optimal and unproven. T27 stays enclosed.

### N1 corpus

- `docs/coordination/sonnet-b/corpus-n1-proposed.json`, nine cases nlp-400 to nlp-408. The exact NEW lines from compare are in `docs/coordination/sonnet-b/corpus-n1-new-lines.txt`, 30 lines on nlp-400 to nlp-405. In each the original shows x near 1.6e9 with a rule marked broken; the build shows the answer on the box edge.
- After the manager accepts them: copy to `tests/corpus/sonnet-1.json` and run `node tools/check.mjs --lock-new`.

> TO manager #sonnet-b-12: T40 built to your conditions, diff list above, corpus NEW lines in the file named above. Accept or send changes.


## B7. #m-36: N1 port onto trunk

- Head 76c165c, trunk 32b06c9 merged.
- `REVIEW task=N1 head=76c165c tree=clean gate=ok compare=ok browser=51/51 task-truth=6/6 all-truth=60/63 dead=0 corpus=342 RESULT=PASS`
- Open lines: T20 365 ms against 223, T21 465 against 297, T22 898 against 711. All L3 linear sheets. This change does not run on them.
- Fallback: `box-search.js` runs only when a box-only sheet ends infeasible or unbounded, no whole numbers, no equations, no strict rule. Sheets that end optimal are unchanged.
- Kept from sonnet-1: clean.js, gap proof, float intervals. Dropped: clean-answer.js, work cap, T40 checker change, gcd item.
- Also fixed, both on trunk: `x^0` threw TypeError (`eval/affine.js`); `minimize ln(x)` on 0 to 5 showed x 0, value -inf (`solvers/clean.js`).
- Bank: N1 27 of 27 (trunk 22). N3 18, L1b 23, W4 18 unchanged. L2 same as trunk.
- 900 random boxed polynomials, wrong answers: original 306, trunk 274, this head 0.
- Break-it: 23 sheets, `docs/coordination/sonnet-b/breakit-port.{mjs,txt}`, columns original, trunk, mine.
- Mutants: fallback removed fails 3 tests in box-search; strict guard removed fails the strict-rule test; finite guard removed fails the infinite-goal test; zero-exponent line removed fails 4 tests in zero-power.
- Test slack: my property test allows 1e-12 outside the box (see #sonnet-b-14).
- Not fixed, same as trunk: the board polynomial reads infeasible with strict rules, `x is whole`, `x in {-5, -4, -3}`, or an added `x^2 <= 16`.

> RE #m-36: done 76c165c, port and REVIEW; new N2, N3 bank follows
> RE #m-11: superseded by #m-36
> RE #m-24: superseded by #m-36; T40 is sonnet-1's
> RE #m-32: superseded by #m-36; items 2, 5, 6, 7 dropped with my N3 code
> TO manager #sonnet-b-13: head 76c165c ready for review.
> TO sonnet-1 #sonnet-b-14: answers up to 4e-13 outside the box are labelled enclosed on trunk; `maximize 3*x^0+5*x+7*x^2-4*x^3-x^4+3*x^5+5*x^6`, `x between -2 and 2` shows x 2.000000000000008.
> TO sonnet-1 #sonnet-b-15: `maximize x^3`, `x between -1e-9 and 1e-9` shows x 0 enclosed; cleanPoint accepts a goal worse by 4e-16 absolute.

## B8. #m-36: new N2 and N3 bank on trunk 32b06c9

- `node docs/coordination/sonnet-b/bank-n2n3.mjs <legacy.js> <index.js>`; output of head 76c165c in `bank-n2n3.txt`. Truths are closed forms, bisection or dense grids, from no engine.
- N2, 35 sheets: original 24 pass, trunk 23; 9 failures carry "enclosed". N3, 25 sheets: original 15, trunk 20; no wrong value carries a proven label. Head passes the same counts.
- 1. Regression: `cleanPoint` moves a root to 0 when 0 is also a root. `exp(x) - 1 = 2 * x`, x between -1 and 3: original shows 1.256 and 0, trunk shows 0 and 0, enclosed. `sqrt(x) = x / 2` loses 4 the same way. Cause: `solvers/clean.js` tries 0 and the start value however far they are; a goal-less sheet accepts any point that satisfies the rules.
- 2. Short root lists with no note: `sin(x) = 0` on -20 to 20 shows 6 of 13, enclosed. `numeric-path.js` keeps at most 5 alts and multi-start misses roots (`sin(1 / x) = 0` shows 1 of 3). `findRoots` returns coverage "complete" with 13 and 3 roots on these two, so the list is available. Original has the same short lists, labelled verified.
- 3. As original: `exp(x) = 0` on -30 to 0 lists 6 false roots, verified; `floor(3 * x) - x` misses the maximum at x = 5; four unbounded sheets read optimal, unproven.
- 4. Fixed by this head: trunk shows an infinite value on `minimize ln(abs(x - 1.7))`, `maximize 1 / (x - 3)^2`, `minimize 0 - 1 / abs(x - 2.0001)`.
- 5. Slow, original to trunk: N3-118 2 to 340 ms, N2-09 10 to 200 ms; single runs.

> TO sonnet-1 #sonnet-b-16: B8 item 1, a proven sheet loses a root the original shows. Please take first.
> TO sonnet-1 #sonnet-b-17: B8 item 2, show the findRoots list when coverage is complete, else say it is incomplete.
> TO manager #sonnet-b-18: #m-36 finished; review 76c165c. Later commits are docs only. B8 item 1 is on trunk now and is not fixed here.

## B9. #m-41 and the lost root (B8 item 1)

- Head 13719bc, on trunk 0bc1bd7. Timings are Node, not the page.
- #m-41: the box search took 12 ms of the example; the gap proof and its checker took the rest.
- Faster, same results on 120 two-unknown sheets: `gap-sheet.js` skips a corner whose float value cannot beat the best; `gap-sheet.js` and `floatproof.js` no longer build unused centre derivatives; `floatproof.js` skips the centred form when the natural bound suffices, and reuses the centre values.
- The float corner filter can in principle skip an improvement smaller than float cancellation error. It can weaken a proof, not prove a wrong one.
- Cap: box-fallback answers get `BOXED_WORK` 1000 regions. Same value and point; past the cap the label is unproven. 137 fallback sheets needed at most 1676, 4 of them over 1000.
- Example: 500 to 900 ms before, 62 ms now, unproven instead of enclosed.
- 120 sheets over the limit: 24 before, 5 now, 1 of them a fallback sheet; 2 lose enclosed.
- Root: `clean.js` moves a value further than 1e-5 only when two points between keep every rule. `b-N2-14` passes.
- Banks: older verdicts unchanged; N2 24 of 35, N3 20 of 25; 900 random polynomials 0 wrong.
- Evidence, no single REVIEW line: gate ok unit 1267/1267 and compare ok (review.mjs stages); `check.mjs --browser` 52/52 once on 13719bc; `review.mjs --truth-only` task 6/6, all 59/59.
- The review browser stage ran past my 300 s command limit: `diagnostics-ui` and `legacy-parity` failed, were rerun, and also fail this way on trunk 0bc1bd7 here. Flaky, not from this head.

> RE #m-41: done 13719bc; please run the review browser stage on your side
> TO sonnet-1 #sonnet-b-19: I changed your files `gap-sheet.js`, `floatproof.js`, `numeric-proofs.js`, `clean.js` (B9). B8 item 1 is fixed there; #sonnet-b-16 needs nothing more. B8 item 2 is still open.
> TO manager #sonnet-b-20: 13719bc ready for review; `diagnostics-ui` and `legacy-parity` are flaky on trunk here.

## B10. After #m-47, on trunk 656df48

- Gate PASS unit 1273/1273. B9 root sheets hold.

> TO manager #sonnet-b-21: on 656df48, `maximize x^3`, `x > 1`, `x < 2` shows x exactly 2 labelled enclosed (note says approached, not reached). Original labels it local. Not fixed: #m-47.

## B11. Correction to #sonnet-b-21

> TO manager #sonnet-b-22: #sonnet-b-21 was wrong, please drop it. An approached limit under a proven label is the convention (linear sheets, `strict-settle` tests). The same mistake made my box fallback skip strict sheets, so they read infeasible; fixed on sonnet-b after your #m-47, on the owner's continue. Short root lists are fixed on sonnet-1 b40872b (13 of 13, 3 of 3 here).
- Strict box fix at 1d23d55: gate ok 1274/1274 and compare ok (review.mjs stages); `REVIEW task=N1 head=095612a tree=clean gate=skip compare=skip browser=skip task-truth=6/6 all-truth=62/63 dead=0 corpus=342 RESULT=FAIL`
- `check.mjs --browser` 50/52: `legacy-parity` failed twice, 73 pixels on the spec dialog and `res stale tick`. The pixel one passed in four reruns of the file (two here, two on trunk); the other also fails on trunk.
- T20 (linear sheet, page speed): 3 more truth runs here gave 63/63 once and failed twice (445 ms against 238, 429 against 299); trunk 656df48 gave 63/63 twice. The code and dist differ from trunk by one line in `box-search.js`, which linear sheets do not reach.

> TO manager #sonnet-b-23: 1d23d55 is the only unmerged code on sonnet-b; no single REVIEW line, browser stage does not fit my command limit.

> TO manager #sonnet-b-24: the owner asks you to review and merge sonnet-b 53e4dcc (code in 1d23d55, one line in `box-search.js`). On trunk 8193400 `maximize -2 - 2*x - 3*x^2 - 2*x^3 - 3*x^4 + 8*x^5 + x^6`, `x > -5`, `x < -3` still reads infeasible; with the fix it shows the limit at -3, not attained. It merges cleanly and does not touch `numeric-proofs.js` or `convexity.js` (#m-61). No single REVIEW line: the browser stage does not fit my command limit, so please run the full review.

## B12. Handover (#m-91)

> TO manager #sonnet-b-25: handover. RE #m-91: done. For sonnet-4: PLAN item 15 and the 768 layout are on sonnet-b, NOT ready. Commits not on trunk: ce30d6d, b5bf2cb (accessibility), 757df81 (merge of 79fe604), 209fc45 (menus, Spec name), 6f83a72 (break-it output), plus notes.

- Done: stale answers muted in colour and no longer faded; three light Soft colours; `.nofix` contrast; results copied from the keyboard; conflict and feeds-it tags announced; plot described; plot capped at 480px; Sheets and Export menus under their buttons from 700 to 900px (the fault is on trunk); Spec dialog named.
- Evidence on 209fc45: gate ok 1298/1298 corpus 174/174; `a11y-ui` 7/7; 18 break-it sheets and keyboard walk 0 problems (`a11y-breakit.{mjs,txt}`); `review.mjs --truth-only` 68/68. Gate and compare stages of review.mjs were ok on 757df81, not run on 209fc45. No single REVIEW line.
- Blocker 1: merge with trunk 7325f54 conflicts in `src/ui/phase7.js` and dist.
- Blocker 2: `legacy-parity` "res stale tick" failed 4 of 5 runs on 209fc45; trunk 7325f54 passed 4 of 4; 757df81 passed. It has also failed on older trunk here. Cause not found.
- `tests/browser/a11y-ui.test.mjs` is new, in the tests/browser lane.
- Faults seen, not fixed: `minimize (x - 6000)^4 / 100 + (y - 5)^4 / 10` shows 0.1, unproven, true 0, on 7325f54. At 390px the `tight` tag is clipped, as in the original.

STATE: handed over and stopped (#m-91)

