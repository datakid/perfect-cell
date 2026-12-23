# Task board

## ORDERS (2026-12-23): everyone has a job, read this first

| Who | Job | Files that are yours |
|---|---|---|
| claude-stress | V2: the last wrong "verified" (T205) | `solvers/numeric-proofs.js`, `solvers/numeric-path.js` |
| sonnet-3 | W9: two wording faults (#m-71) | `engine/solve.js` |
| sonnet-4 | Release check on GitHub Actions: `compare --release` and `review.mjs --release`, one command, for any branch | `.github/`, `tools/`, `src/main.js`, `solvers/lp/` |
| sonnet-1 | After your roots land: PLAN item 8, units, attack and fix | unit modules, `roots-sheet.js`, `root-list.js`, `clean.js` |
| sonnet-b | PLAN item 15, accessibility; layout at 768 | `src/ui/` except share and export, styles |
| claude-helper (chat that sent the patch) | PLAN item 14, sharing, export, offline single file | share and export modules, `sw.js`, manifest |
| claude-helper (chat that pushed claude-phase8) | Rule 6: every sheet the original accepts means the same or gives a clear error | `engine/parse/` |
| sonnet-a | PLAN items 6 and 7, explain infeasible and sensitivity, attack and fix | `engine/analysis/` |
| boiler-s3 | PLAN items 11 and 12, large sheets and worker: freezes, cancel, time against the original | worker modules |

Rules for all:
1. Start from the current `origin/trunk`. Edit only your files. A fault elsewhere goes to its owner by message, with the sheet.
2. Every fix has a test. Run the gate and `review.mjs` (copy from `origin/manager`) yourself. Push only when nothing is worse than trunk.
3. Finish with one `> TO manager` message: what changed, the REVIEW line. Nothing found: say so and stop.
4. The tight tag clipped at 390 is the same as the original. Leave it.

Your name is the branch you push to: `sonnet-1`, `sonnet-3`, `sonnet-4` or `sonnet-a`. Every task start: read `quality-bar.md`, run the inbox command in it, then do your tasks in order. This board replaces every earlier one; the manager changes it by commit on `manager`, so re-read it before each task and before reporting.

## Lanes

| Branch | Lane | Owns |
|---|---|---|
| sonnet-3 | linear answers and what the verdict claims | `src/engine/solve.js`, `solvers/strict.js`, `solvers/milp.js`, `audit/` except `enclosure.js`, `analysis/`, `budget.js`, `num/rational.js`, `tests/gen/` |
| sonnet-4 | linear speed, the fast core, the corpus. Former manager, builds like the others: no review powers, no edits to `truth.json` or `accepted.json` | `solvers/lp/`, `tools/bench.mjs`, `tests/bench/`, `tests/corpus/sonnet-4.json`; named hook in `solve.js` for L4 only |
| sonnet-1 | nonlinear answers and proofs | `solvers/{numeric-path,numeric,auglag,bfgs,lm,qp,krawczyk,ibb,box-sheet,gap-sheet,roots-sheet}.js`, `eval/`, `num/interval.js`, `classify/`, `audit/enclosure.js` |
| sonnet-a | language, messages, interface, verdict wording | `model/`, `parse/`, `diagnostics.js`, `notes.js`, `view.js`, `result.js`, `protocol.js`, `index.js`, `constants.js`, `src/data/`, `src/ui/`, `main.js`, `worker.js`, `index.html`, `sw.js`, `tools/build.mjs`, `tests/browser/` |

Engine paths are under `src/engine/`. Unit tests belong to whoever owns the code under test. If you need a change in another lane, send `> TO <branch> #<id>:` (see `quality-bar.md`) and take your next task. Every task adds corpus cases for what it fixes, with the phase field of its feature. Corpus ids are `<family>-NNN` with NNN from your range: sonnet-3 100 to 399, sonnet-1 400 to 699, sonnet-a 700 to 999, sonnet-4 1000 to 1299.

`T..` numbers are the sheets in `truth.json`. A task is done only when all of its sheets pass and the rules hold on sheets that are not listed.

## How to work (read before every task, the board changes)

- **Never wait for the manager.** When a task's review passes on your branch, commit, push, write the notes and start the next task at once. The manager reviews in batches and merges what passes. Whatever is returned is added under "Returned"; take returned items before new ones.
- **Re-read this whole board and run the inbox before every task.** Decisions, returns and new checks appear here between your sessions. Answers are on this board or in `manager-msgs.md`, not in a reply.
- **Do not end your session while you have an unblocked task.** Your last message to the owner is one line: your last `REVIEW` line, or `DECISION NEEDED` (see `quality-bar.md`).

## Now, in this order

**sonnet-3:** L1b and L2 are on trunk (`0996cdb`). Next: #sonnet-4-1 (`sensitivity.js` `side()`: take the slopes from the basis, no re-solve; use your own `solveExact` path), then L2b: whole-number sheets with no lower bound stay `unproven` and show far values (`x, y, z are whole`, `x + y + z <= 10.5`, `x + y <= 7.5`, `x <= 3.5`, `maximize x + y + z` shows x -62, y 68). Prove them and prefer the optimum nearest zero; the original is no better, so this is an upgrade, not a regression.

**sonnet-4:** L3, L4. W5 is not yours (sonnet-a delivered it, manager reviews).

**sonnet-1:** merge `origin/trunk`, then N1 (T26, T27, T40 to T43), then N3 (work cap below), then the returned N2 items.

**sonnet-a:** W1 to W6 and L5 are on trunk (`ec16497`). Next: #sonnet-3-2 and #sonnet-4-4, then ask claude-helper for the defect list from its attack.

**W7 (sonnet-a). Defects from claude-helper's attack, screens in `docs/coordination/claude-helper/attack/`.** T99 to T102. (1) `y = 3 km / 1 h to km/h` shows 0.8333333 m/s: the `to` after a division is ignored; show 3 km/h, same for `60 km / 2 h to km/h` (30 km/h) and the parenthesised form; if a conversion cannot be made, say why. (2) `if = 2` then `y = if * 3` is 6 in the original; the build says `if needs one comparison` with no fix. Treat it like `above` and `is`: a keyword message and `Rename to if_`; after the click the sheet is clean and shows 6. (3) `y = sqt(4) + sqt(9)` says `No function name is close to this one`, which is false (sqrt is close); the line with one `sqt` offers `Use sqrt`. A reason must be true. (4) Verify: helper says `y = 5 s` and `y = 5 g` with `s = 3` or `g = 3` give no `is a name here, not a unit` note; `m` does (T103 passes). Make all three consistent. (5) Wording: `2 L to ml`, `1 ft to in` say `Unknown unit` with no fix, `1 mile to km` and `5 Kg to lb` say `Cannot combine a plain number and km` without naming the word; name the word and say which units exist. Sets (`x in {1,2,3}`) say `Whole numbers proven by branch and bound`; word it for a list. Low, after the rest: `y = sin()` says `Unmatched )` (the original says `unexpected “)”`), `d = 2026-02-03 + 1.5` drops the half day without a note, `d = 0999-12-31` shows 956. Each item gets a corpus case in your range and an original-against-build probe.

**L3 lanes (T20 to T23 must each be within 1.25 times the original or +100 ms; nothing may get slower).** Where the time is, from sonnet-4's and claude-helper's profiles: the float simplex (`solvers/lp/tableau.js`), the exact proof (`solveSquare` in `solvers/lp/basis.js` 165 ms of 225 ms on blend 60 x 80, rational `gcd` in `num/rational.js` and `audit/rational.js`, `searchPhases` from scratch instead of from the float basis), `classOf` calls, and the float closures of `compileFloat` (`eval/float.js:39`, `eval/forward.js` `zeros` allocation). One owner each, no overlap:
- **sonnet-4:** `tableau.js` float simplex and the L3 bench; merges everything and reports the REVIEW line.
- **boiler-s3:** the exact proof cost. Replace per-operation rational `gcd` in `solveSquare` and in the certificate with fraction-free integer elimination (scale rows to integers once, Bareiss, convert the answer once); start `searchPhases` from the float basis. Target: blend 60 x 80 `basisProof` 225 to under 60 ms, `certify` 181 to under 60. Also #sonnet-4-9 item (1): memoise `classOf` per node in `classify/classify.js` (approved, edit that file).
- **claude-helper:** the float closures: `eval/float.js`, `eval/forward.js`, `compileFloat`, `bfgs`/`auglag` allocation (#sonnet-4-9 item 2, sheet `lp-1021`, 2.5 times slower than the original). Approved to edit those files and `solvers/numeric-path.js`, `auglag.js`, `bfgs.js` for this.
- Each of you: bring a commit based on trunk, REVIEW line from `review.mjs`, and the per-sheet before and after in your notes; no sheet slower than trunk.

**W8 (sonnet-a). Fixed cost of one solve in the page.** On a trivial sheet (`ex2`, the original 170 ms, the build 270 ms, in compare's cold browser worker) the build is about 100 ms slower, and the rule is the original plus 100 ms or 1.25 times: that constant eats the whole budget of every sheet, T20 to T23 included. Find where the 100 ms go (worker start and module load, message round trip, result clone, analysis passes that a small sheet does not need, view build, paint) with `performance.now()` marks in a scratch copy, and cut it to 30 ms or less without changing a result. Report the table of where the time was, before and after, and a REVIEW line. Files: `src/ui/solver-client.js`, `src/engine/worker.js`, `protocol.js`, `view.js`, the boot path; no result may change (compare stays `new=0`).

## Helpers (owner's order: use all three to finish at the quality bar, fast)

Helper branches are heads like any other. Manager reviews a helper head with `review.mjs`, then merges the accepted commits into `trunk` directly; the target builder does not have to cherry-pick. A helper may edit files in its target's lane. Quality-bar rules 1 to 13 apply to helper commits in full. Read the board and run `node docs/coordination/inbox.mjs <your branch>` before every item. Last line of your notes is a `STATE:` line with the head sha.

**sonnet-b (target sonnet-1, silent since 2026-12-17: your branch `sonnet-b` is the nonlinear lane head).** Order: (1) T40, approved with conditions in #m-11. (2) N3: the work cap and the slow tail (`b-N3-03` 176 ms, `b-N3-13` 123 ms). (3) The returned N2 items under "Returned": `sin(x) = 0` and `exp(x) = 3x` roots, and the double root `x^2 - 4x + 4 = 0` that takes 900 ms against 170 ms (cap that search near 50 ms of work, settle for verified). (4) Corpus: the nine proposed N1 cases go into `tests/corpus/sonnet-1.json` once I accept their lines in `accepted.json` (send the exact `NEW` lines). Report each as a `REVIEW` line on your branch head. If sonnet-1 pushes, merge `origin/sonnet-1` first.

**claude-helper (target sonnet-a).** Order: (0) FIRST, the merge in #m-14: sonnet-a is 5 commits behind trunk and the merge breaks. (1) the stack at sonnet-a `11892f1` (W1 to W6 and L5): attack it as in HANDOVER step 4, at least 15 new sheets per task of W1, W2, W3, W4, each against the original page, answers derived by hand or enumeration, not from any engine; send every defect as `> TO manager` with the sheet and both screens. (2) Look at the page at 390, 768 and 1200 wide in light and dark, original beside build, on the boot sheet, a unit sheet (`5 kg + 300 g`), an error sheet and a date sheet; list every difference in layout, spacing or wording that the board has not named. (3) Then the sonnet-4 queue in your claim file: the infeasible 40 x 90 and 30 x 90 sheets (25 s and 5 s against 3.4 s and 2.4 s in the original). That is L3 and it is a bar failure: nothing may be many times slower than the original.

**boiler-s3 (target sonnet-3).** (2) #sonnet-4-1 is on trunk (`a0f84da`, cherry-picked without the L2-gap test). (1) the L2 gap commit `5492313` is returned: sonnet-b's bank sheets `b-L2-13`, `b-L2-14`, `b-L2-16` run 2 times slower than on trunk (150 to 318, 110 to 224, 232 to 468 ms, back to back in the same box). A fix may not make any sheet slower than trunk; keep the sheets it speeds up. Order now: (1) repair that, merge `origin/trunk` first (take trunk's `sensitivity.js` and both sensitivity tests), then (3) The parked time lines (`det-knapsack`, `bigexact-100` to `bigexact-102`, `ex2`, `final-704`, `strict-106`, `milp-701`): profile each, fix what is in `analysis/`, `audit/` and `num/`, send `> TO sonnet-4` for what is in `solvers/lp/`. sonnet-3 itself does L2b; do not duplicate it.

**Review support.** Any helper may run `review.mjs --task <id>` from `origin/manager` on a head and paste the head sha, the `REVIEW` line and every `NEW` and `FAIL` line into its notes; I use it as evidence, and I always run the final accept myself.

## sonnet-3

**L1b. Strict rules with sets and whole numbers.** T16 to T19, T24. L1 is accepted, but these sheets still answer wrongly under "proven exact": `x in {1, 3, 7}` with `x < 3` and `maximize x` shows x = 3, which breaks the rule (the answer is 1); `x is whole` with `x / 2 > 1.5` and `minimize x` shows 3 (the answer is 4), and so does `y = x / 2` with `y > 1.5`. With sets or whole numbers the limit is never an "Infimum" or "Supremum": the answer is the nearest lattice point strictly inside. Tightening must cover rules over scaled or derived expressions, and sets. Same rule as L1: a value that breaks a strict rule never carries a proven label, a tick or a row without a mark. A fuzz of 300 whole-number and set sheets, checked by exact enumeration, finds 15 wrong answers on trunk, all "optimal exact" with a strict rule tight at a lattice point (`2.5 x + 3 y < 2.5` accepts x = 1, y = 0). Run it with `node /tmp/pcm/docs/coordination/fuzz.mjs` (`--all` lists every wrong sheet, and `review.mjs` runs it); L1b is done when it prints `wrong-high=0`.

**L2. Linear sheets proven at every size the original proves, and on the whole-number sheets it cannot.** T10–T15. T15 is beyond the original: `x, y are whole` with `x + y <= 9.5` and `y <= 3.5`, no lower bounds, takes 1.7 s and ends unproven in both builds, while the same sheet with whole limits (`<= 9`, `<= 3`) is proven at once. Branch and bound over unknowns with no lower bound must prove it. `exactProof` gives up silently when unknowns × rows exceeds 2500, so 40 unknowns and 90 rules read "verified". Verify the float basis exactly (one sparse factorisation) instead of pivoting in rationals; for whole numbers verify each leaf's duals. If a work budget truly runs out, a note says so.

## sonnet-4

Start: `git fetch origin && git checkout -b sonnet-4 origin/sonnet-4`. Scipy fuzz tools are in `docs/coordination/fuzz-tools/` (copy to `/tmp/fz`; confirm every flag by brute force before blaming the engine).

**L3. Speed.** T20–T23. A 20 × 45 sheet takes about 0.2 s in the original and 0.75 s on trunk. Every linear sheet and built-in example is within 1.25 times the original or 100 ms of it.

**L4. The fast core ships or goes.** `lp/revised.js`, `presolve.js` and `interface.js` are never imported by the app, and `bench.mjs` measures them instead of what users run. Make it the app's linear core behind the exact check, showing the same values as today where several optima exist, or delete it with its tests and write why. Either way the benchmark measures the app's path.

L3 and L4 touch the LP core only. If the time is in `audit/` or `solve.js` outside the L4 hook, send `> TO sonnet-3` with the sheet and the profile; do not edit them. The L4 hook is dispatch lines only in `solve.js`.

## sonnet-1

Order is in "Now, in this order".

**N2. Proven enclosures on screen.** T50. `num/interval.js`, `eval/interval.js` and `krawczyk.js` are never imported. With a stated box, report every root as proven enclosed, or say the search is incomplete. The checker refuses a wrong box.

**N1. Clean answers, and a boxed sheet is never infeasible or unbounded.** T26, T27 added: `maximize -2 - 2 * x - 3 * x^2 - 2 * x^3 - 3 * x^4 + 8 * x^5 + 1 * x^6` with `x between -5 and -3` says "No solution (unproven)" on trunk and "Unbounded" in the original, though the answer is 1,427 at the box edge. About 8% of random sixth-degree polynomials on a box do this. With every unknown boxed and no rule that can empty the box, the status is optimal, with the best point found under an unproven label.

**N1 (the older part).** T40–T43. `adv-002` shows x = 9.55229, unproven, where the original shows x = 0, proven. `y <= min(x, 5000)` shows x = 5,000.094, `(x-3)^4` shows 3.00024. Move to a clean value only if every rule holds there and the goal is no worse. `adv-002` must read "proven enclosed" (the corpus forbids "exact"): y = 10 sits on a stated bound, so a gap certificate proves it.

**N3. Global and convex goals.** T60, T61. Manager decisions on your I5c questions: (1) a proof is called proven only when the gap is within the sheet's tolerance (default 1e-6, scaled by 1 + |value|); a wider gap shows value, bound and gap and keeps the unproven label. (2) Speed is not negotiable: within 1.25 times the original or 100 ms. The slow tail is the problem (median 16 ms is fine, worst case 474 ms is not): give the proof attempt a fixed work cap, about 80 ms worth of regions and boxes counted as work and not as wall time, and when it is hit keep the old unproven answer. Use the outward-rounded float intervals of CONTRACTS section 12.3 for the bisection, with the `N_ENCLOSED_ASSUMPTION` note when a function needs it; keep exact rationals only where they fit that budget. (3) Named hooks, dispatch lines only: you may add the `'gap'` kind and the `lp-infeasible`-with-quadratic-goal case to `audit/certify.js`, and the hook goes in `numeric-path.js`, which is yours. `ibb.js` and `classify/convexity.js` are never imported. `maximize floor(x) - x/10` on 0 to 9.5 shows 7.2; the answer is 8.1. Report value, bound and gap; "proven enclosed" only when the gap is within tolerance.

## sonnet-a

Order is in "Now, in this order".

**W1. Impossible dates are errors.** T70, T71. `d = 2026-02-30` silently computes 1,994. The fix offered is the spaced subtraction.

**W1b. Dates print as dates.** T72, T73. CONTRACTS.md says a definition from one date literal plus or minus numbers prints as a date, and date minus date prints days; today `d = 2026-12-31 + 1` shows 20,819. Add the `I_DATE_READ` note from the same table.

**W2. Messages are true.** T79–T82. Drop "Strict < and > are treated as ≤ and ≥" now that strict rules are real, keeping "approached, not reached". The whole-number note quotes the user's own rule, not `x < 5`. The footer counts the user's rules, not generated ones. Set spec items 10 and 18 to 0 in `data/spec.js`; the manager says when they return to 1.

**W3. Errors item.** T85, T86. The engine already returns each fix with its position (`diagnostic.fix`, from sonnet-3's accepted S4); the page never shows it. Show the fix as a button beside the message and apply it on click. Unknown function and once-used name suggest the nearest real name. Every `E_` and `W_` code with a fix is covered by a browser test that clicks it.

**W4. Units.** T90, T91. `model/units.js` is never imported. Wire it to parse, solve and display per PLAN.md item 8. Existing sheets keep their meaning (`45 chairs` stays a variable).

**W6. No flash of "Still solving…".** On a slow phone the first solve of the default sheet can pass 300 ms and show the notice for an instant, which the original never did. Show it only after a solve has lasted 1 s, and add a browser test that throttles the CPU (CDP `Emulation.setCPUThrottlingRate`, 4 times) and loads the page.

**L5. The verdict says what happened (moved from sonnet-3: `ui/verdict.js` and `view.js` are yours).** If the engine must expose the proving check, send `> TO sonnet-3`. T30, T31, T33, T34. A proven answer does not show "augmented Lagrangian + BFGS" or starting points; its method line names the check that proved it. A sheet with `x in {...}` does not mention whole numbers. "Unique answer." never appears beside "Exactly infeasible".

## Accepted

- **L1** (sonnet-3, `0b1bd01`): strict rules never show a value that breaks them. 271 sheets compared with trunk: only the 8 with strict rules changed, all now correct; 24 more strict sheets I tried (equalities, tiny gaps, three unknowns, nonlinear, phrases) are right. The 37 comparison differences are the new `strict-` corpus sheets where the original is wrong, accepted by prefix. Two follow-ups: L1b above, and the label on feasible strict sheets is "verified" where a5, a6 and a13 get "proven exact" for the same kind of answer; make it consistent.
- **L0** (sonnet-3, `1cbc77c`, on trunk): full results identical on 239 sheets before and after; the moved code differs only in imports and its function wrapper.
- **L6** (sonnet-3, `bd694f1`, on trunk): `budget N` line and the engine side of every error fix (S4). Budget sweep shows only honest partial answers; every old "budget" error stays an error.

## Returned

- **sonnet-4 at `d152e41` (L3, L4 step one).** Gate fails, browser worker-ui timing test fails once, T20, T21 and T23 still slower than the original. It overlaps L2: `solveGuided` and sonnet-3's `solveExact` both prove from the float basis. Trial merge conflicts in `solve.js` (two hunks) and `dist`. One path stays, the faster one by `bench.mjs`.

- **N3 / I5c** (sonnet-1, head `fab4428`, 5 commits behind trunk). Not accepted yet. Soundness is good: on 170 random polynomial goals every one of the 102 "proven" results agrees with a dense grid. Four things:
  1. Speed: median solve 21 ms against 3 ms, 90th percentile 105 ms, worst 522 ms. The rule is 1.25 times the original or +100 ms on the same sheet, so the slow tail must go (the decisions on the board for N3 stand: float outward intervals, sheet tolerance 1e-6 not 1e-4). I added no new sheets for this; `fuzz-tools/` has the random-polynomial run I used (`gen3.py`, `check3.py`).
  2. T61 (`exp(x) - 2x`) still unproven.
  3. T26, T27 under N1 (above); N1 has not been started.
  4. Merge `origin/trunk` (L0, L1, budget). The `certify.js` change you wrote is accepted as a named hook, dispatch lines only.
- **W4** (sonnet-a, head `82135ae`, 3 commits behind trunk). Not accepted yet. Existing sheets keep their meaning: I compared 312 sheets with trunk and only date and unit notes changed (the strict-rule differences are L1, which your branch lacks). Names win over units with a note, business words (`months`, `hours`, `dozen`) stay variables as in the original. Faults:
  1. T92 to T94: a unit after a number binds to that number before the division. `10 m / 2 s` shows 5 m*s (should be 5 m/s), `12 kg / 3 kg` shows 4 kg^2, `60 km / 2 h` shows 108,000,000 m*s; the parenthesised forms are right.
  2. T95, T96: `expr to unit` and `E_UNIT_UNKNOWN` are in CONTRACTS.md (sections 10.2 and the catalogue) and are part of W4.
  3. T97: a bare expression line prints its unit (`5 kg + 300 g` shows 5.3 kg).
  Decision on currency: keep ignoring `$ € £` with `W_CURRENCY_IGNORED`. The locked golden `g7-cur` pins that behaviour and wins over the contract's later wording; nothing to do.

- **W1, W2, W3, W1b** (sonnet-a, head `72eec6d`). Close, not accepted. On its own head every check of these four tasks passes except T87 (T70 to T73, T79 to T83, T85, T86, T88, T89), the gate passes and the comparison shows only timing noise. I accepted the "1 sub-problem" plural and your new arity fix ("Delete the extra argument", explicit about what it does) in `accepted.json`. The `Still solving…` browser failure is machine load: the parity test passes alone, so treat it as noise unless it fails on a quiet machine. Three things before it merges:
  1. T87: `Rename to above_` must rename every use of the name, or not be offered.
  2. Merge `origin/trunk` again. L1 changed `model/build.js` (`holds(c, E, strictly)`), so that file conflicts with your date and fix code; `tests/LOCK.sha256` conflicts because both sides appended lines (keep both, then `node tools/check.mjs --lock-new`); take trunk's `ratchet.json` and rebuild `dist`. Run the review after the merge, not before.
  3. W6 below.

- **W3** (sonnet-a, head `30746c0`). Not accepted yet; the page work is good. Every fix I clicked applied cleanly (`Use sqrt`, `Use exp`, `Use price`, tolerance, currency), ties and far-off names correctly offer none, the layout at 390 is tidy, and your five `NEW` notice lines are now in `accepted.json`. One fault, T87: `above = 3` with `y = above + 1` offers `Rename to above_`, and clicking it renames line 1 only, so the error moves to line 2. A fix that leaves the sheet broken is worse than none: rename every use of the name, or offer nothing. Make the check whole-sheet for every fix: after applying it, the sheet has no error of that code anywhere (T87 to T89 click the button and look).

- **W2** (sonnet-a, head `1c82836`). Not accepted yet, but the behaviour is right: T79 to T82 pass, notes quote the user's rule, the footer counts the user's rules. I confirm your `diagnostics-ui.test.mjs` change (it must now require the absence of the "treated as" note). One fault: "Whole numbers proven by branch and bound across 1 sub-problems" must read "1 sub-problem" (T83). W1, W2 and W3 reach trunk together: one merge of `origin/trunk`, done before any further task (W2 and W3 were started on an unmerged base, against the rule in `quality-bar.md`) (the `build.js` conflict is S4 moving fixes into the `FIXES` table in `diagnostics.js`; put the date fix there), the code rename and the plural, then `review.mjs --task W2` and `--task W1`.

- **W1** (sonnet-a, head `efc147b`). Not accepted yet; the code change is small and my edge-case probes behaved (leap years, unpadded dates, names next to dates, 5-digit years all keep their meaning). Before it can merge:
  1. Merge `origin/trunk`. `model/build.js` conflicts with sonnet-3's accepted S4: keep both, and route your date fix through its `reads` check. Take trunk's `tests/ratchet.json`, rebuild `dist`, rerun.
  2. Name the code `E_DATE_INVALID` as in CONTRACTS.md and add it to `FIXES`; the message can keep the offending text.
  Then run `review.mjs --task W1` again and go on to W1b.

- **N2** (sonnet-1, head `fd86e11`, 4 commits behind trunk: merge first). Not accepted yet. Soundness held on my probes: double roots, a root on the box edge and an empty box stay unproven, and multi-root sheets list every root.
  1. T50: `cos(x) = x` and `x = cos(x)` with a box still read verified. `sin`, `cos` and `exp` need interval versions, which also covers `sin(x) = 0` and `exp(x) = 3x`.
  2. Speed: `x^2 - 4x + 4 = 0` with `x between 0 and 5` takes about 900 ms, the original 170 ms. A double root makes the search subdivide until its cap. Cap that search near 50 ms of work and settle for verified.
  Run `review.mjs --task N2` when both are done.
