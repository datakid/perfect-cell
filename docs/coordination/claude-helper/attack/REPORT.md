# Attack on sonnet-a W-stack, merge head ec16497 (trunk 0996cdb plus sonnet-a 11892f1)

Method: each sheet typed into the original page (legacy/index.html) and the build (dist/perfect-cell.html) at 1200 wide; answer, notice, notes, fix buttons read from the page; every fix button clicked and the sheet read again. Expected values worked out by hand: day counts and calendar dates with Python datetime, conversions from the unit constants, strict-rule answers by arithmetic. Run: `node docs/coordination/claude-helper/attack/run.mjs <worktree> sheets-w1.json out.json [shots-dir]`, read with show.py. Sheets: sheets-*.json (about 180). Screens: shots/<id>-original.jpg and shots/<id>-build.jpg.

## Sheets by task
- W1 impossible dates: 30 (leap years, 1900 and 2100, month 0 and 13, day 31 of 30-day months, dates inside rules and sums, one-digit forms). 27 correct (defects 9 and 10).
- W1b dates print as dates: 18 (day counts, month ends, leap day, negative days, date minus date, name-defined dates). 17 correct (defect 9).
- W2 messages are true: 37 (strict whole-number rules with decimals and negatives, continuous strict with attained and approached optima, nonlinear, sets, footer counts). Every answer and every reading correct; 1 wording defect below.
- W3 errors with fixes: 34, every offered fix clicked. 5 defects below. Rename fixes (`above`, `is`) rename every use: correct.
- W4 units: 64 (36 conversions and sums with known results, 18 spelling, prefix and name-versus-unit cases, compound targets). every other value correct to the digits shown; 5 defects below.

## Defects (priority first)
1. D10 W4. `3 km / 1 h to km/h` shows 0.8333333 m/s; `(3 km / 1 h) to km/h` the same; `60 km / 2 h to km/h` 8.333333 m/s. The `to` is ignored with no message. `10 m/s to km/h` gives 36 km/h and `100 km/h to m/s` 27.77778 m/s. Expected 3 km/h and 30 km/h.
2. D04 W3. `y = sqt(4) + sqt(9)` says "No automatic fix: No function name is close to this one." `y = sqt(4) + 1` offers Use sqrt, and `a = sqt(4)` / `b = sqt(9)` offers it for line 1. The reason given is false.
3. D07 W4. `m = 3` then `y = 5 m` shows 15 with no note. The board says names win over units with a note (W_UNIT_SHADOWED: "m is a name here, not a unit"). Same for `s = 4`, `y = 2 s` and `g = 9`, `y = 2 g + 1`.
4. D05 W3. `if = 2` then `y = if * 3`: the original shows 6; the build says "if needs one comparison: if a > b then … else …" with no fix. `above` and `is` get "is a keyword" with Rename to above_ / is_. `if` should read the same.
5. D03 W2 (L5 item). `x in {1,2,3}`, `y in {4,5}`, `x + y < 8`, `maximize x + y` says "Whole numbers proven by branch and bound across 1 sub-problem." `x in {1, 3, 7}`, `x < 3` says tightened "on whole numbers". The board says a sheet with a set does not mention whole numbers.
6. D08 W4. `2 L to ml` says "Unknown unit ml" with no fix; the contract offers the nearest unit (mL differs only in case). `1 ft to in` says "Unknown unit in", no fix (`inch` exists).
7. D09 W4. `1 mile to km` and `5 Kg to lb` say "Cannot combine a plain number and km" / "... lb"; the left side is read as a name. The message does not say which word is not a unit. `1 mi` and `1 inch` work.
8. D06 W3. `y = sin()` and `y = max()` say "Unmatched )". The bracket is matched; the call has no argument.
9. D01 W1b. `d = 2026-02-03 + 1.5` prints 2026-02-04 and `d = 2026-02-03 + 1/2` prints 2026-02-03; the half day is dropped silently (the original shows 2,022.5 and 2,021.5).
10. D02 W1. `d = 0999-12-31` shows 956 and `d = 0001-01-01` shows -1: years below 1000 are not read as dates (1000-01-01 is). The contract says any valid calendar date.
11. W3 low. After an error ("Last good answer shown") the fix button of the older answer stays visible. Clicking it does nothing (checked with lines inserted above its target: the text stays as typed), so it is safe but inert.

## Checked and correct
Leap years 2024, 2000, 2028; 1900 and 2100 rejected; 2026-02-30, -04-31, -06-31, -09-31, -12-32, month 0 and 13 rejected with line numbers; fix "Write as subtraction" yields the old arithmetic (1,994); date minus date 14, 365, 358, -183; date results 2026-03-01, 2024-03-01, 2026-03-02, 2025-12-31; 1900-02-28. Every tightened reading true (2 x > 7 reads 2 x ≥ 8; 0.3 x > 0.9 reads x ≥ 4 with x = 4; 0.1 x < 0.3 gives 2). Supremum/Infimum labels only where the strict rule binds. Footer counts the user's rules (sets and whole-number lines not counted). Renames of keywords rename every use. Conversions 5.3 kg, 5 m/s, 4, 3,200 m (two units print in SI per section 10.4), 11.02311 lb, 16.4042 ft, 24 h, 7 day, 1.5 h, 15 m^2, 10 m/s, 0.4535924 kg, 1,000 g, 10 m*s, 2.5, 4 m^2, 3 m, 2 m, 3,600 s, 13.88889 m/s, 6 kg*m/s^2.

## Second pass at sonnet-a f3f78e7 (W7), 2026-12-20
All 179 sheets of the first pass were run again on the merge head ec16497 and on f3f78e7 (build side, answers, notices, fix buttons, notes read from the page). 25 sheets changed; every change is one of the defects below being fixed; no sheet got worse.

Fixed: 1 (D10: `3 km / 1 h to km/h` 3 km/h, `60 km / 2 h to km/h` 30 km/h), 2 (D04: `sqt(4) + sqt(9)` offers Use sqrt and the fix renames both), 3 (D07: gutter reads "3 | 15 · m is a name here, not a unit", also for s and g), 4 (D05: "if" is a keyword, Rename to if_ gives y 6), 6 (D08 and D09: `ml`, `in`, `mile`, `Kg` say Unknown unit and the list of units, with Use mL, Use inch, Use mi, Use kg; each fix gives the right value: 2,000 mL, 12 inch, 1.609344 km, 11.02311 lb), 8 (D06: `sin()` and `max()` say Unexpected ")": nothing between the brackets), 9 (D01: a date plus half a day prints "2026-02-04 + 0.5 day"), 10 (D02: 0999-12-31 and 0001-01-01 are dates).

Still open: 5 (D03), partly. `x in {1, 3, 7}`, `x < 3`, `maximize x` now says "Best value in the list proven by branch and bound" (fixed) but still "Strict < and > on whole numbers are tightened". `x in {1,2,3}`, `y in {4,5}`, `x + y < 8`, `maximize x + y` still says "Whole numbers proven by branch and bound across 1 sub-problem." and the tightened note says "on whole numbers". Not rechecked: item 11 (stale fix button).
