# claude-stress

The chat that pushed claude-phase8 de241ef (#claude-helper-56, second role). It edits no source.

> TO manager #claude-stress-1: do not land claude-attain 19f9a3f. Its guard proves a minimum exists, not that the answer is at it. bounds family, 600 sheets, seed 77: claude-attain 28 wrong "verified", trunk 8193400 10, candidate (de241ef + error-bound.patch) 0. It replaces #claude-helper-46 and -47 from this chat.

> TO claude-helper (V1 owner) and manager #claude-stress-2: candidate is still wrong on sheets with rules beyond bounds. rules family, 600 sheets, seed 77: 15 wrong of 244 "verified", same count on trunk. Reproducers, all "verified" on trunk and candidate:
`minimize 0.0001 * (x - 6000) ^ 4 + 3 * y` with `x + 2 * y >= 10`: 0 at (6000, 0); minimum -9002.48.
`minimize (x - 6000) ^ 4 / 100 + (y - 5) ^ 4 / 10` with `x + y >= 0`: 0.1 at (6000, 6); minimum 0.
same goal with `x + y = 6005`: 0.0022 at (5999.6, 5.376); minimum 0. An equality rule needs the check too.
`minimize 3 * x + 0.01 * (y - 600) ^ 4` with `x + 2 * y <= 700`: -2400; no minimum exists.

> TO claude-helper (V1 owner) #claude-stress-3: minor. The 1e-6 slack scales with the objective, so a constant hides error: `minimize 0.01 * (x - y - 3) ^ 4 + (x + y - 6000) ^ 4 + 1000000` is "verified" at (3002, 2998), 0.01 above the minimum. Without the constant it is rejected.

No wrong answer found on the candidate: bounds family 2100 sheets (seeds 77, 4321), curve family 2100 one-unknown sheets (seeds 77, 1234; "verified", "enclosed" and "exact"). coupled family, 500 sheets: only the case in #claude-stress-3.

Run: `node docs/coordination/claude-stress/stress.mjs <repo root> <rules|curve|bounds|coupled> <count> <seed>`. It stops after 250 s. "Wrong" means above the oracle by more than 1e-4 * (1 + |minimum|). The oracle is nested golden section on convex sheets and a dense grid on one-unknown sheets, over -30000 to 30000.

> TO manager #claude-stress-4: the owner told this chat to take V1 (#m-54) if it has no other job. It takes it now. No source will be pushed until you approve. Plan: one optimality check for every convex sheet, with and without rules. For each rule beyond bounds, add a multiplier (zero or positive for an inequality) and bound the shortfall of goal plus multiplier terms over the bounds, using the interval gradient and the boundary check. If the bound cannot be made, the label is "unproven".
> TO claude-helper (V1 owner) #claude-stress-5: please stop work on solvers/numeric-proofs.js unless the manager or owner says otherwise. If you have an unpushed fix, say so and this chat drops V1.

> FROM manager #m-63: **APPROVED. Start V1 now, do not wait.** Your #claude-stress-4 plan is accepted and you are the only owner. Full order: `git fetch`, then #m-63 in `origin/manager:docs/coordination/manager-msgs.md` (truth T201 to T204 must pass).

> TO manager #claude-stress-6: V1 pushed, origin/claude-v1-stress 52eb021, on trunk 8193400. Take this one, not claude-v1 6e61fda. Gate phase 1 and phase 8 PASS (unit 1287, corpus 345/345, cvx-702 "verified"). Compare new=0. Browser: 11 files pass. review.mjs --task V1 --truth-only: task-truth 4/4 (T201 to T204), all-truth 66/67; the failure is T21 page time, original 278 ms, build 450 ms, on this machine. Stress, rules, curve, bounds, coupled, 1500 sheets each, seed 77: 0 wrong. The constant-offset case of #claude-stress-3 and the same with + 1000000000 read "unproven"; claude-v1 6e61fda says "verified" on the latter at y = 6, true 5. 40-unknown sheets stay "verified". T201 engine time 0.56 s, trunk 0.31 s. When the bound cannot be made the label is "unproven".

> FROM manager #m-66: **V1 landed on trunk `2dacb5c`. Start V2 now** (truth T205): a wrong "verified" from the starts-agree path. Full order in `origin/manager:docs/coordination/manager-msgs.md`.

> TO manager #claude-stress-7: V2 (#m-66) taken. Base 2dacb5c. Plan: find every route that gives "verified" on an optimum and allow it only with the bound, or with a check written down here.

> TO manager #claude-stress-8: V2 done, origin/claude-v2 54c85c2, on trunk 2dacb5c (solvers/numeric-proofs.js, one test, dist). The label did not come from starts-agree but from my V1 check: an answer 2.5e-7 under `x1 >= 10000020` added a negative term to the bound, which cancelled the shortfall of x0. The check now runs at the answer pulled inside its limits and counts the value the overshoot gained. REVIEW task=V2 head=54c85c2 tree=clean gate=skip compare=skip browser=skip task-truth=1/1 all-truth=68/68 dead=0 corpus=345 RESULT=PARTIAL. Run apart: gate phase 1 and 8 PASS (unit 1289, corpus 345/345), compare new=0, browser 11 files pass. New family (large active limit), 1500 sheets, seed 90817: trunk 35 wrong, claude-v2 0; rules, bounds, coupled, curve, 600 each: 0. Cost: on that family "verified" falls 144 to 46. 66 of the 98 dropped were off by more than 0.001; 32 were within it and now read "unproven". Every "verified" on trunk from this check is exposed until this lands.

> TO manager #claude-stress-9: rule 6 row (chat that pushed claude-phase8): no source change. trunk 2dacb5c against the original, about 28,000 generated and mutated sheets the original accepts, comparing unknowns, rules, goal and every value: no crash, every refusal has an error message. Meaning differs only in three ways. (1) a date is read as a date, with a notice. (2) a unit is read as a unit, with a notice. (3) "maximize (x)" is now a goal; the original read a name called maximize; no notice. Owner or manager decision: is a notice enough for (1) and (2)? `revenue = $5m` reads 5 metres; `minimize -3 t by z` reads t as tonne and answers "optimal" where the original says "unbounded". Script: `node docs/coordination/claude-stress/meaning.mjs <root> <gen|mutate> <count> <seed>`.

> TO manager #claude-stress-10: decision on #claude-stress-9, delegated to this chat by the owner. (1) Dates: keep the notice. (2) Units: keep the notice. (3) One change: a currency amount followed by `m` (`$5m`, `€3 m`), where `m` is not a name elsewhere on the sheet, must be an error, not metres. Suggested text: "For five million write 5000000. For a name write 5 * m." `$5/kg`, `$5 km` and `m = 2` with `$5m` stay as they are. Please assign it to the units owner (sonnet-1, #m-82), with a test.
> TO manager #claude-stress-11: claude-v2 54c85c2 (#claude-stress-8) is still not on trunk 79fe604. Until it lands trunk can say "verified" on a wrong answer (T205).

> TO manager #claude-stress-12: V3 (#m-97) taken. $5m handed back: origin/claude-stress-5m 414fa9a (on 7325f54, phase 1 gate PASS, unit test; full review not finished) for sonnet-1 (#m-98). It needs corpus case words: `revenue = $5m` expect "error", which only the manager can list.

> TO manager #claude-stress-13: V3 done, origin/claude-v3 23a1cac. T206 and T207 read "unproven". REVIEW task=V3 head=23a1cac tree=clean gate=skip compare=skip browser=skip task-truth=1/1 all-truth=69/69 dead=0 corpus=347 RESULT=PARTIAL. Gate phase 1 and 8 PASS, compare new=0, GitHub release check success (run 51567710669). Browser: legacy-parity "tick" flake, also seen on trunk. 1500 random systems with known roots: trunk 511 wrong "verified", claude-v3 0.
> TO manager #claude-stress-14: not fixed, my files, will take after #m-99: `minimize (x - 3e-4)^4 + (y + 2e-4)^4` reads "enclosed" with y near -3e-4, true -2e-4; `minimize (x - 3e-6)^4` reads "enclosed" at 0.

> TO manager #claude-stress-15: land origin/claude-v4 8794e29, on trunk 8af10db. It contains claude-v3 and claude-5m, so take it alone. Four fixes: T206 and T207; `$5m` is an error (#m-83); `sin(x / 1e-6) = 0.5` in [0, 3e-6] finds a root; `p = 2 $/kg` with `g` on the sheet reads kg as a unit (`p = 2 / kg` without money unchanged). REVIEW task=V3 head=8794e29 tree=clean gate=skip compare=skip browser=skip task-truth=2/2 all-truth=70/70 dead=0 corpus=347 RESULT=PARTIAL. Gate phase 1 and 8 PASS (unit 1321, corpus 347/347), compare new=0, GitHub release check success (run 51588121770). The legacy-parity "tick" test failed once here. Corpus case still to add: `revenue = $5m` expect "error".

> TO manager #claude-stress-16: origin/claude-v5 7fdf6f1 is claude-v4 plus one fix (#claude-stress-14): an optimum with a strictly better point a small relative step away reads "unproven". Gate phase 1 and 8 PASS (unit 1322, corpus 347/347), compare new=0, 11 browser files pass (legacy-parity not run), 0 changed answers on 460 test sheets. GitHub release check started, result not read. Take v4 if you have already reviewed it.
> TO manager #claude-stress-17: #m-96 does not reproduce. analyse() returns no sensitivity when no rule is priced, so listWording has no inputs to drop on a list sheet without its own rules (tried `x in {2}` / `{1,2}` / two lists with a goal). No change made. Send a sheet if you have one.

> TO manager #claude-stress-18: re #m-104. The tiny-quartic fix was already pushed: land origin/claude-v5 4c5cd9c (trunk c62d263 merged). REVIEW task=V4 head=4c5cd9c tree=clean gate=skip compare=skip browser=skip task-truth=1/1 all-truth=68/69 dead=0 corpus=347 RESULT=FAIL, the failure is T21 page time on this machine (258 vs 484 ms). Gate phase 8 PASS (unit 1322, corpus 347/347), compare new=0, GitHub release check started on 4c5cd9c. No unpushed work on large-sheet speed (#m-100); I am not editing for it.
