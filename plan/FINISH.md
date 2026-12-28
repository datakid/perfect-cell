# FINISH.md: finish Perfect Cell

One brief for any agent. Put this file in the root of `github.com/datakid/perfect-cell`.
It was written from commit `f677771` on `main` (2026-12-28).

**This file wins** over `CLAUDE.md`, `AGENTS.md`, `PLAN.md`, `docs/STATUS.md` and `docs/HANDOVER.md` on what to do next. Those files are history: they order you to read a `manager` branch and `plan/BUILD-PLAN.md`, and neither exists. `plan/CONTRACTS.md` (data shapes) and `plan/TESTS.md` (harness) still apply.

---

## 1. The job

The app turns plain lines (equations, goals, limits) into answers with a trust label. It runs offline with no dependencies. The spec list in `src/data/spec.js` marks 23 of 24 items built. Four jobs remain, in this order:

| Job | Outcome |
|---|---|
| A. Green base | The gate passes on `main` and `dist` matches the source |
| B. Scale | The last spec item is met, or its measured limit is put to the owner |
| C. Visual polish | The existing design, finished. Not a redesign |
| D. Release | Docs are true, the build is fresh, the owner approves |

Do A first. B and C may then run in parallel on separate branches.

## 2. What is known

Each fact is marked **measured**, **read** (seen in code or files) or **unconfirmed**.

- **Measured:** the `check` workflow fails on `f677771`. Its log was not available, so the full list of causes is unconfirmed.
- **Read:** `dist/perfect-cell.html` is stale. It has neither `src/engine/solvers/lp/kernel.js` nor `src/data/keywords.js`. A stale build is one likely cause of the failure.
- **Read:** `tests/bench/last.json` is old and has no 500 x 2000 results. Do not quote it.
- **Read:** the two 500 x 2000 cases are under `ASPIRATIONS` in `tests/bench/targets.mjs`, so `tools/bench.mjs` reports them without gating on them.
- **Read:** the commit that restyled the answer panel says the legacy screenshot comparison differs by design and needs a newly approved baseline.
- **Read:** branch `claude-panel` holds an older spec list, a self-test and a fraction display. `main` later gained its own self-test and fraction display. Do not merge the branch. Compare it once and list anything still missing.
- **Unconfirmed:** `claude-panel` says currency is read but ignored. `main` marks Units as built and has `money-*` tests. Settle this in job A.

### Where the 200 ms goes

Measured in a headless browser on an unknown machine, seed 1, median of 5, milliseconds:

| Stage | cover 500 x 2000 | randomSparse 500 x 2000 |
|---|---|---|
| `build(text)` | 73 | 111 |
| `sparseForm` | 2 | 16 |
| `solveKernel` | 169 | 748 |
| Whole run | **267** | **828** |
| Kernel iterations | 1065 | 2338 |
| Limit | 200 | 200 |

What follows from this:

1. Reading the text alone uses over half the limit on `randomSparse`. A faster solver cannot reach 200 ms by itself.
2. `cover` needs about 1.3 times the speed. That looks reachable.
3. `randomSparse` needs about 4 times overall. If `build` does not improve, the kernel must become about 10 times faster. It may not be reachable in plain JavaScript. Nobody has shown that it is.

## 3. Rules

1. A weaker label is acceptable. A wrong value with a strong label never is.
2. Only `src/engine/audit/certify.js` assigns trust.
3. Never edit locked files or expected values to get a pass: `legacy/`, `tests/oracle/`, `tests/golden/`, `tests/LOCK.sha256`, `tests/ratchet.json`, or existing corpus cases. Adding cases is fine.
4. Never raise a limit, change a seed, shrink a benchmark sheet, cache an answer or detect a test sheet.
5. No clock or random call in `src/engine/`, except the existing `ms` stamp in `solve.js`. Use work budgets.
6. No new dependencies. No comments in code files (the linter rejects them). No file in `src/` over 600 lines.
7. The same sheet must give the same answer, bit for bit, on every run.
8. No sheet changes meaning without a visible message.
9. "Done" means you ran the command and pasted its last line. If you could not run something, write "not run".
10. Work on a branch. Nothing reaches `main` without the owner's approval.

**Ask the owner only when** a locked expectation looks wrong, a dependency seems necessary, or section 5 or 6 says so. Decide everything else and note it in one line.

## 4. Job A: green base

1. Run these and save the output:
   ```
   node tools/check.mjs
   node tools/check.mjs --browser
   node tools/bench.mjs
   node tools/contrast.mjs
   ```
2. Run `node tools/build.mjs`, then the gate again. List what still fails.
3. Fix each remaining failure at its cause.
4. For the legacy screenshot comparison, keep every text and DOM check. Only the pixel comparison may move to a new baseline, and only with images the owner has approved.
5. Settle currency: test `cost = $5`, `total = cost * 3`, and a sum of `$` and `€`. If currency is ignored, set Units to `0` in `spec.js` and build it. Different currencies must not be added, and there are no exchange rates.
6. Replace the text of `AGENTS.md` and the top "Follow the manager" block of `CLAUDE.md` with: `Read FINISH.md first. It decides what to do next.`

**Done when:** the gate prints `RESULT=PASS` locally and in CI, the browser tests pass, and a second build leaves `dist` unchanged.

## 5. Job B: scale

**Target:** both 500 x 2000 cases finish in 200 ms or less, from text to answer, median of 5 after one warm-up run. Name the machine and browser. Also report the first, cold run.

### B1. Measure before changing anything

Add a stage timer under `tests/bench/`, outside the engine. It reports `build`, `sparseForm`, `solveKernel`, everything else, and the iteration count. Then take a CPU profile of each case. Within the kernel, separate the LU solves, refactoring, row pricing and the row update loop.

### B2. Try these in order

Change one thing at a time and measure it. Keep it only if it is faster and every test passes. The causes below are hypotheses until the profile confirms them.

| # | Where | Change |
|---|---|---|
| 1 | `build` | A fast path for lines made only of numbers, names, `+ - *` and one relation. It must produce the same tree, positions and messages as the full path. Prove that with a property test |
| 2 | `build` | Remove repeated passes over all lines or names that the profile shows |
| 3 | `kernel.js` | Fewer iterations: small fixed, seeded cost shifts to break ties, removed before the final answer, followed by a clean-up solve |
| 4 | `lu.js` | Replace the growing list of row updates with a Forrest-Tomlin update, so each solve touches less |
| 5 | `lu.js` | Skip zero parts in the solves when the input is mostly zeros |
| 6 | `kernel.js` | Update only rows touched by columns that changed, using the column index already built |
| 7 | `kernel.js` | Keep a short candidate list for row pricing. Do a full scan before declaring the answer optimal |
| 8 | before the kernel | Remove duplicate and dominated rows. Map answers and line numbers back to the user's lines |

### B3. Correctness for every change

- Same status as `solveBoxed` and the same goal value within 1e-9 relative, on at least 500 random sheets across all six families and several seeds.
- The original-rule audit still passes. If the kernel gives up, `solveBoxed` still takes over.
- Two runs give identical bits.
- The other 8 benchmark sheets still meet their limits.

### B4. Whole numbers

The spec item also names best-bound search and cuts. `src/engine/solvers/milp.js` is depth-first and solves every branch from scratch. Build:

1. Best-bound node order, with a short dive first to find an answer.
2. Restart each branch from its parent's basis.
3. Gomory or cover cuts at the root only. Each cut must be valid for every whole-number answer, checked against `tests/reference/brute.mjs`.
4. A reported gap when the work budget ends the search.

The 200 ms limit does not apply to whole-number sheets.

### B5. Finish or stop

- **Both cases at 200 ms or less, and B4 built:** move them from `ASPIRATIONS` to `TARGETS`, then set Scale to `1` in `spec.js`.
- **Every row of B2 tried and still over:** stop. Keep Scale at `0`. Give the owner the before and after table, the profile, and this choice:
  1. Keep the target and leave the item open.
  2. Accept a new wording that states the measured time for each family.
  3. Allow a WebAssembly kernel, embedded in the single file.

The owner chooses. An agent never rewrites the target.

## 6. Job C: visual polish

### What must stay

This is the identity. Polish makes it more exact and does not replace it.

- The mark: a cell with an open corner and a square fill handle. The answer panel is that same shape.
- The fill shows trust: solid for proven, tinted for verified, dashed for unproven.
- **Sharp:** graph paper, square corners, thin lines, system sans with monospace.
- **Soft:** dot paper, rounded panels, serif headings.
- Both skins in Auto, Light and Dark. Existing colour tokens. The mark draws itself on load and on each solve.
- All 76 keywords stay reachable.

Do not add gradients, glass blur, glow, new fonts, new accent colours, icons beside headings, or extra cards.

### What to fix

| # | Seen or read | Do | Accept when |
|---|---|---|---|
| 1 | Seen at 390 px: the keywords sit between the sheet and the answer, pushing the answer past the first screen | On phones, show one keyword group at a time with a row of group names to switch | With the first example, the answer value starts within the first 844 px |
| 2 | Seen at 390 px: formulas are cut at about 18 characters because the result column takes up to 40% | On phones, put each result under its own line, or narrow the column. Keep line numbers, highlight and cursor aligned | `profit = (price - cost) * units` is fully readable, or scrolls with a visible cue |
| 3 | Seen at 390 px: header and sheet buttons are small and tightly packed | Enlarge the touch area and group the switches | Every phone target is at least 40 px high, with no sideways page scroll at 320 px |
| 4 | Seen on desktop: the keyword block is dense and competes with the sheet | Quieter chips, one shared label column, even row gaps | The sheet and the answer read first in a blurred screenshot |
| 5 | Read: the left card and the answer column start at different heights | Align the first text line of both columns | The baselines match within 1 px at 1280 and 1440 px |
| 6 | Seen on desktop: the handle on the active line and the notch in the answer panel can look clipped | Check at 1x and 2x, and snap to whole pixels | No stray edge or gap in any of the 4 light and dark skin pairs |
| 7 | Read: `styles.css` states many rules twice, with later lines overriding earlier ones | Merge them into one rule each, in a separate commit | Screenshots before and after are identical |

These items come from light Sharp renders and the stylesheet. The answer panel was seen only in the stale `dist` build. The current source was rendered through a cross-site test page, where the solver stopped with an error, probably because of that setup. Confirm it solves under `node tools/serve.mjs`, and reproduce each item before fixing it.

### States to check

Render each in Sharp and Soft, light and dark, at 390 and 1280 px: first example, solved with several answers, impossible with conflict lines, unproven, unreadable line, empty sheet, slow solve, long names with 14 unknowns, Spec dialog, open menu, print.

**Done when:** every row above is accepted, `node tools/contrast.mjs` passes, keyboard use and reduced motion still work, and the owner has approved the before and after images.

## 7. Job D: release

1. Correct `README.md`: current benchmark table, what is built, and no claim that files are missing when they are present.
2. Replace `docs/screenshot.png` with one from the final build. Aim for under 300 KB (it is 2 MB now).
3. Refresh `tests/bench/last.json` with `node tools/bench.mjs`.
4. Run `node tools/build.mjs`. Open `dist/perfect-cell.html` straight from disk and try all seven examples, Share, Export and offline use.
5. Run every command from section 4 once more, plus `node tools/check.mjs --mutate`.
6. Ask the owner for approval, then merge.

## 8. Progress log

Add one line per finished step: date, step, commit, last line of the command output. Keep it short.

| Date | Step | Commit | Evidence |
|---|---|---|---|
| 2026-12-28 | First paint: sheet in the HTML, modules preloaded | uncommitted | Headless Chrome, 3 alternating loads each, median: sheet visible 3411 to 828 ms, answer 5418 to 3597 ms, first contentful paint 984 to 860 ms. Unit tests not run |
| 2026-12-28 | A5 currency tested | uncommitted | `$5 + €4` gives 9 with W_CURRENCY_IGNORED, so currency is ignored. Units set to 0. Not built |
| 2026-12-28 | A6 agent files | uncommitted | AGENTS.md and the top of CLAUDE.md replaced |
| 2026-12-28 | B1 stage timer, `stages.html` | uncommitted | Headless Chrome 157, 2 cores: cover 211 ms (cold 433), randomSparse 866 ms (cold 910). No CPU profile |
| 2026-12-28 | C1 to C3 phone layout | uncommitted | Answer value starts at 742 to 806 px at 390 and 320 px, no button under 40 px, no sideways scroll. Images not approved |
| 2026-12-28 | A5 currency built, Units set to 1 | uncommitted, from `dd182f8` | `model/currency.js`. Browser run of tests/unit and tests/props: 1158 pass, 0 regressions; 22 files that need Node, `bench.test.mjs` and `lib.test.mjs` not run. Corpus 347/347 same as `dd182f8`. Two currency samples in `fixes` and `diagnostic-fixes` tests changed, because `x = $5` no longer warns |
| 2026-12-28 | B2 rows 1 and 2, smaller version | uncommitted | Lines without phrase words skip the phrase passes and each line is parsed once. Headless Chrome 157, 2 cores, median of 5, old to new: cover 216 to 187 ms (cold 343), randomSparse 907 to 930 ms (no gain) |
| 2026-12-28 | B2 row 6 | reverted | Row updates through the column index: kernel 127 to 128 ms and 779 to 775 ms |
| 2026-12-28 | B1 kernel split, one run | uncommitted | randomSparse 769 ms: factor 117, solves 393, pricing and row updates 254. Build adds about 95, so free LU work would still miss 200 ms. It needs far fewer iterations (2338 now) |
| 2026-12-28 | B4 item 2, best-bound only | uncommitted | `lp/warm.js`. 300 of 300 random sheets match brute force. Items 1, 3 and 4 were already in `best-bound.js`. `branch` in `milp.js` still solves from scratch |
| 2026-12-28 | A1 to A4, B2 rows 3, 4, 5, 7, 8, B3 on the final build, C4 to C7, D | | not run |

### Next, in this order

1. Run `node tools/build.mjs`, then section 4. `dist` and `precache.json` do not yet hold `model/currency.js` or `lp/warm.js`.
2. Run `node tools/check.mjs --mutate`. `tests/mutants.json` is locked and may name lines that changed in `build.js`, `tableau.js`, `best-bound.js`, `phrases.js` or `lexer.js`.
3. Update the `W_CURRENCY_IGNORED` row in `plan/CONTRACTS.md` to the new message in `diagnostics.js`.
4. C4 to C7, then D. Scale stays at 0 until the owner chooses in B5.

## 9. Final report to the owner

Plain words, under 150 words: what now works, the two benchmark times with the machine, what is still open, and the one decision needed, if any.
