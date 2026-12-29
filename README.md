# <img src="icons/icon.svg" width="40" alt="Perfect Cell logo" align="top"> Perfect Cell

An offline, single-file solver that reads plain lines: equations, goals and limits in, answers out.

![Perfect Cell solving a sheet](docs/screenshot.png)

## Entry
- `index.html` is the app. It loads `src/` as modules, so it needs a server: `node tools/serve.mjs`.
- `bench.html` runs the plan benchmark in the browser.
- `tests/keywords.html` checks every keyword and runs the 347 corpus sheets. `tests/click-check.html` clicks every keyword in the app.
- `legacy/index.html` is the locked copy of the original single-file app.
- Not in this copy: `dist/perfect-cell.html` (build it with `node tools/build.mjs`), `tools/check.mjs`, and most of `tests/unit`, `tests/props` and `tests/browser`. They remain in the GitHub repository.

## First paint
- `index.html` carries the first example as text, and a small inline script shows the saved or shared sheet before the modules arrive.
- Every module is preloaded. `node tools/build.mjs` rewrites that list, and `--check` fails when it is out of date.
- `stages.html` prints build and solver timings for the two 500 x 2000 sheets to the console.

## Features
- Plain-line sheet editor with live per-line results, examples menu, spec dialog and answer copy.
- Engine: exact simplex with branch and bound for linear sheets, Levenberg-Marquardt and augmented Lagrangian with BFGS for the rest, independent audit and a trust label on every answer.
- Two skins (Sharp, Soft), each in Auto, Light and Dark.
- One brand mark (the sharp cell icon) for both skins, in the header and as the favicon.
- The mark traces itself on load and on every solve. The favicon plays the same animation and takes its colours from the active skin and theme.
- Reduced-motion preference is respected.

## Keywords
- `src/data/keywords.js` holds the 76 keywords, in nine groups, all visible under the sheet. One click inserts at the cursor and selects the part to replace.
- Hover or focus shows an example. Arrow keys move between keywords, Escape returns to the sheet.
- Goal keywords start their own line. Functions wrap the selected text. Nothing is inserted inside a note.
- Spelling variants the parser also accepts (such as `maximise`, `no less than`, `hr`) have no separate button.

## Polish pass
- Surfaces: layered shadows, top-edge highlight, background grain, accent glow under the answer cell.
- Sheet: active line number, error lines flagged in the gutter, focus ring on the card, results dim only on slow solves.
- Answer: values animate only when they change; the cell handle repeats the brand motion.
- Plot: baseline, gradient area, halo on the answer point, strokes stay crisp at any width.
- Examples menu: numbered, arrow-key navigation, hidden items no longer reachable by Tab.
- Spec dialog: sticky header, built/next count with progress rule, Close button.
- Copy: every message shortened and made impersonal.
- Copy button no longer copies placeholder values for unconstrained names.

## Identity pass
- The brand mark is the answer panel: a cell with a notched corner and a fill handle. Soft keeps the handle inside a rounded panel.
- The panel shows trust: filled for proven, tinted for verified, dashed for unproven.
- Graph paper behind Sharp and under every plot, dot paper behind Soft. Colour gradients and glass blur removed.
- Larger wordmark, verdict heading and values. One selected state for the theme and skin switches in both skins.
- Styles only: no markup, script or engine change. `src/ui/styles.css` and `dist/perfect-cell.html` carry the same rules.

## Spec items built in this pass
- Tolerances: defaults are feasibility 1e-7 (scaled), whole 1e-6, audit 1e-6. A line `tolerance 1e-9` sets feasibility; whole and audit follow at ten times it. Accepted range 1e-12 to 1e-3, one such line per sheet, anything else is a line error. The exact path never tests feasibility tighter than 1e-9; the audit still applies the requested value.
- Determinism: every clock cut-off in the engine is replaced by a work counter (`BUDGET` at the top of the script: `start`, `whole`, `tree`, `exact`). The clock is read only to report `ms`. The result carries `work`.
- `PerfectCell.milp(L, ints, R, tol)` and `PerfectCell.simplex(A, ops, b, c, feas, W)` changed their trailing arguments.
- Under automation the page logs `[toltest]` and `[determinism]` lines next to the existing `[coretest]` and `[selftest]` ones.

## Currency
- `$`, `€` and `£` beside a number are units: `cost = $5`, `total = cost * 3` gives 15 $. Different currencies are never added, and there are no exchange rates.
- One currency mixed with plain amounts (`$5 + 3`) keeps its old value, 8, and shows a warning.
- `12 $/h` prints per second unless the line ends in `to $/h`.

## Storage
- `localStorage` only: `pc.sheet`, `pc.prev`, `pc.theme`, `pc.skin`.

## Self-test
Open `index.html?selftest` from a web server to run the test sheets in the page. The single-file build does not carry them. The gate also runs on every push to main.

## Not built yet
The in-app Spec dialog marks one item "next":

- Scale: the target is 200 ms for 500 unknowns and 2000 rules, and it is not met. Sheets of 100,000 cells or more now use a sparse LU dual simplex (`src/engine/solvers/lp/kernel.js`, `lu.js`); if it gives up, the dense solver in `boxed.js` takes over. Alternating old and new code in one page (median of 5, seed 1): cover 472 to 253 ms, randomSparse 1192 to 911 ms. The benchmark on the final code gave 341 ms for cover and 1069 ms for randomSparse; timings vary between runs. The other 8 benchmark sheets meet their limits. Whole-number sheets have best-bound search, root cuts and a reported gap; best-bound branches restart from their parent (`src/engine/solvers/lp/warm.js`), while the first depth-first pass still solves each branch from scratch. Sheets of that size read "verified", not "exact", and show no sensitivity.
- `tests/bench/last.json` is the older Node run from the repository. Refresh it with `node tools/bench.mjs`.

## Long chains and goals that level off
- After the multi-start search, smooth sheets without whole numbers get a longer descent (`src/engine/solvers/lbfgs.js`, called from `finish.js`). Chains of 60 to 200 squared terms now reach 0.
- A goal that levels off far from the start, such as `minimize atan(x)`, reports its limit as an infimum or supremum instead of "unbounded". The check samples far points, so the trust label stays "unproven".

Known limits:
- `maximize exp(x)` says "optimal" near 7e304. It should say "unbounded".
- `minimize 1/x` with `x >= 5000` reports a minimum of about 7e-16 at a huge x, not a limit of 0.

Limits of the built optimum proof: the interval search stops at 8 unknowns and takes no equations; convex proofs skip whole numbers and non-smooth sheets.
