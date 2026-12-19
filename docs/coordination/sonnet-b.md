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

STATE: B1 pushed, next: owner picks the next bank (L5 verdict wording, L3 speed corpus) or relays #sonnet-b-2 to #sonnet-b-6; re-run the matrix after any lane push
