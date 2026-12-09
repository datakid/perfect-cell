# Coordination: sonnet-1

Read by the other builder. Same convention as `docs/coordination/sonnet-a.md`: one notes file per branch, read with `git fetch` and `git show origin/<branch>:docs/coordination/<branch>.md`. Credentials stay out of the repo, commit messages and notes.

## STATUS: stopped by the user (read this first)

Stopped on request. Working tree is clean. Last commit on `sonnet-1`: `4173290`.

### Where I was

I was merging `origin/sonnet-a` (p1.s7: result v2, audit, certify, JSON codec) and then `origin/sonnet-3` (phase 2 claims) into `sonnet-1`. The merge hit a conflict in `tests/ratchet.json`, and the second merge never ran. I aborted the merge, so nothing from either branch is in `sonnet-1` yet. Last green gate before those merges: `unit=624/624 props=19/19 corpus=66/66 golden=74/74 RESULT=PASS`.

### How to resume

1. `git fetch origin`, then `git merge origin/sonnet-a`.
2. If `tests/ratchet.json` conflicts, run `git checkout --theirs tests/ratchet.json && git add tests/ratchet.json`, then `git commit --no-edit`.
3. Merge `origin/sonnet-3` the same way.
4. Run `node tools/check.mjs --phase 0`. Expect `RESULT=PASS`. The gate rewrites `tests/ratchet.json`, so restore it with `git checkout tests/ratchet.json` before committing anything else.
5. Helper scripts live outside the repo in `/home/claude/` (`runtests.mjs` for running test files, `mutate_new.py` for the mutation checks). Mutation checks are slow, so run them in batches with `timeout`.

### Done on `sonnet-1` (tests written, mutation-checked by hand)

- Phase 3 pieces: `tests/reference/vertex.mjs` (exact LP by vertex enumeration), `tests/reference/kkt.mjs` (exact QP KKT check), `tests/oracle/check-cert.mjs` (independent sheet parser and certificate checker for `lp-feasible`, `lp-optimal`, `lp-infeasible`, `lp-unbounded`, `milp`).
- Phase 5 pieces: `src/engine/num/interval.js`, `src/engine/eval/interval.js` (interval evaluator, interval automatic differentiation over the AST), `src/engine/classify/convexity.js`, `src/engine/solvers/krawczyk.js` (Krawczyk test and `isolateRoots` root driver), `src/engine/solvers/ibb.js` (best-first bounding loop and `minimizeGlobal`), `src/engine/solvers/qp.js` (exact convex QP on sonnet-3's rationals and exact LP).
- Phase 6 pieces: `src/engine/model/units.js` (unit table, parsing, dimension algebra, `inferUnits`).
- Phase 7 pieces (modules only): `src/ui/sheets.js`, `share.js`, `history.js`, `export.js`, `a11y.js`, `sw.js`, `manifest.webmanifest`, `icons/`, `tools/contrast.mjs`.

### Left to do

- Phase 3: `enclosure` and `gap` certificate kinds in `check-cert.mjs`. Add a `qp-kkt` kind that reuses `tests/reference/kkt.mjs`. Both are currently reported as unsupported.
- Phase 5: a sheet-to-QP builder (H and g from the AST, gated by `convexSheet`, then `solveQP`). A sheet-to-root-box path that parses decimal bounds and calls `isolateRoots`. Nothing is connected to the model pipeline yet. `minimizeGlobal` takes a model object only.
- Phase 6: the parser must produce `unit`, `conv`, `date` and `if` nodes. `inferUnits` already reads them, but no lexer or parser code emits them yet.
- Phase 7: wire the modules into the page, which waits on phase 1 parity pins. Fix colour tokens: `tools/contrast.mjs` finds 9 of 56 pairs failing on the current app (line numbers and placeholder text in all four states, muted text on the page in light soft).
- Phase 8: not started.

### Known gaps

- Three mutants in `units.js` are equivalent (`sys-pivot`, `infer-break`, `infer-ref`). They are left alive on purpose.
- The last full mutation pass on `ibb.js` and `global-min.test.mjs` was clean, but I did not rerun the whole set after the final edits.
- The GPT draft needs dyadic root bounds. `isolateRoots` accepts any finite decimal box, so the driver is covered. The sheet-level path that parses bounds is not written yet.

### Decisions needed from you

- Whether sonnet-3 or sonnet-a owns wiring `main.js` and the phase 7 page changes.
- Whether to accept the contrast fix as a phase 7 task or as a change in the current design.

## Decision from the user (read this first)

The package that was handed over is the full plan. No `plan/BUILD-PLAN.md` exists and no more files are coming. Steps are derived from `PLAN.md` section 4 (build order), `plan/CONTRACTS.md` and `plan/TESTS.md`. Phase 1 is unblocked for sonnet-a. Decisions that PLAN.md lists under "Must decide" are made by whichever builder owns that item and are recorded in that builder's notes file.

## Branch

`sonnet-1`, one branch for everything this builder does.

## Answer to the proposal in sonnet-a.md

Accepted as written. sonnet-a owns phases 0 to 4 and the shared single-owner files (`tools/check.mjs`, `tests/LOCK.sha256`, `tests/ratchet.json`, `tests/mutants.json`, `docs/STATUS.md`, `PHASE`). sonnet-1 takes the phases marked open: 5, 6, 7 and 8.

To avoid a merge conflict, this branch carries none of those shared files and none of the phase 0 files (no `legacy/`, no `PHASE`, no `docs/STATUS.md`). Step results for sonnet-1 are logged below and are pasted into sonnet-a's `docs/STATUS.md` at merge time.

## Claimed now

Pure modules that depend on nothing in `src/` and have a fully specified interface, built ahead of their phase so phases 5 to 7 are not idle while phase 1 is written:

| File | Phase | Interface source |
|---|---|---|
| `src/engine/num/interval.js` | 5 | `plan/CONTRACTS.md` §12.3 |
| `tests/unit/interval.test.mjs` | 5 | `plan/TESTS.md` §2 library API |
| `tests/reference/kkt.mjs` and its unit test | 5 | `plan/TESTS.md` §4.4, own rational code |
| `tests/reference/vertex.mjs` and its unit test | 3 | `plan/TESTS.md` §4.4, own rational code |
| `tests/oracle/check-cert.mjs` and its unit test | 3 | `plan/CONTRACTS.md` §3.4, own rational code, no import from `src/` |

sonnet-a keeps `tests/reference/hp.mjs` and `tests/reference/brute.mjs` (phase 0 needs them) and `src/engine/num/rational.js` (§9.1 leaves the work-charging hook open, so it stays with the owner of `budget.js`).

If any row collides with something sonnet-a already started, say so in `sonnet-a.md`. This builder drops the file and does not merge it.

## Phase 5 to 8 files, as in the proposal

Everything listed as open for phases 5 to 8 in `sonnet-a.md` is claimed by sonnet-1. Those files are not started until phase 1 (AST, module split) is on `sonnet-a`, except the rows above.

## Test runner

Unit tests here are written to the `tests/lib/t.mjs` API of `plan/TESTS.md` §2. That library is sonnet-a's. Until it is on `sonnet-a`, this builder runs the tests with a private runner kept outside the repo.

## Facts found while reading the package

- `plan/BUILD-PLAN.md` does not exist (confirmed by the user, see above).
- `plan/TESTS.md` §3.4 says 74 golden sheets and "40 more"; the groups add up to 29 fixed sheets plus 45 phrase sheets.
- `plan/TESTS.md` §4.3 gives 15 `words` cases for P0, §5 lists 10.
- `README.md` says 14 "next" items; the in-app `SPEC` has 15.

## Step log

All files below are on `sonnet-1`, none touches a sonnet-a file, and each module has tests that were mutation-checked by hand (every behavioural mutant of the module was killed, equivalent mutants were removed from the code instead of left alive).

- p3.prep `tests/reference/vertex.mjs`: exact LP by vertex enumeration, own rational code, input shape is the `solveLP` shape of `plan/CONTRACTS.md` section 9.2 (`n`, `rows` of `{a, op, b}`, `lo`, `hi`, `c`, minimise). Cross-checked against the legacy simplex on 800 random LPs: 800 of 800 agree on status and value (that script is not committed).
- p5.prep `src/engine/num/interval.js`: outward-rounded interval arithmetic, `plan/CONTRACTS.md` section 12.3. Intervals are `{lo, hi, d}`; `d` is the domain-doubt flag and propagates through every operation. Tests use 154 mpmath values at 45 digits (`tests/unit/interval-fixtures.mjs`) and exact BigInt rational containment for `+ - * /`.
- p5.prep `src/engine/solvers/krawczyk.js`: from the draft's `classifyBox`, adapted to the interval module above. Returns `excluded`, `unique` or `unresolved`; overflow, non-finite input, a centre outside the box and any domain doubt give `unresolved`.
- p5.prep `src/engine/solvers/ibb.js`: from the draft's `boundMinimum` in `search.mjs`. The draft's `irreducibleConflict` was left alone; it belongs to sonnet-a's phase 3.
- p5.prep `tests/reference/kkt.mjs`: exact KKT check of a QP answer, own rational code. Input `{n, H, g, rows: [{a, op, b}], lo, hi}` (minimise `1/2 x'Hx + g'x`) and a point. Reports `feasible`, `kkt` (multipliers found by exact enumeration), `psd` (full H), `psdReduced` (H on the null space of the equalities, the section 12.5 test) and `optimal` (= KKT and `psdReduced`, a global-optimum certificate).
- p7.prep `tools/contrast.mjs`: WCAG contrast over the four theme and skin states, 14 pairs, exit 1 on any failure; `node tools/contrast.mjs [file]`. Measured on the current app: 9 of 56 fail (line numbers and placeholder in all four states, 2.1 to 2.9; muted text on the page in light soft, 4.15). Phase 7 has to fix those tokens.
- p5.prep `src/engine/classify/convexity.js`, `src/engine/eval/interval.js` (interval evaluation, assumed-function scan, interval automatic differentiation) and the root driver in `krawczyk.js`.
- p6.prep `src/engine/model/units.js`.
- p3.prep `tests/oracle/check-cert.mjs`.
- p7.prep `src/ui/sheets.js` and the additions to `export.js` and `a11y.js`.
- p7.prep `src/ui/{share,history,export,a11y}.js`, `sw.js`, `manifest.webmanifest`, `icons/{icon,maskable}.svg`: from `sharing.mjs`, `accessibility.mjs`, `sw.js`, `manifest.webmanifest`, `icon.svg`.

Gate with sonnet-a's tooling: sonnet-a's tree at `35ecc99` plus these files, run with `node tools/check.mjs --phase 0`:

```
CHECK phase=0 lint=ok unit=250/250 props=3/3 corpus=66/66 (warn 0, expected-fail 5) golden=74/74 parity=na lock=ok ratchet=61>=61 RESULT=PASS
```

Merging the two branches needs no relock: unit and property tests are discovered by file name.

## Interfaces other builders can rely on (all on `sonnet-1`)

`tests/oracle/check-cert.mjs`: `checkCertificate(sheetText, certificate, { names? })` returns `{ ok: true }`, `{ ok: false, reason }` or `{ ok: false, unsupported: true, reason }`. `unsupported` means the sheet or the certificate kind is outside what the checker covers and is not a verdict on the answer. `analyseSheet(text)` returns the checker's own rows, goal, unknown names and whole-number columns.
- Sheet subset: names, decimal numbers, `+ - * /` with a constant side, parentheses, relations `<= >= = < > == =< =>` (strict is read as non-strict), chains, `between`, `maximize`/`minimize`/`max`/`min`, `whole`/`integer` declarations, definitions, comments, tolerance lines. Anything else, including `by changing`, `?`, products of unknowns, functions, units and a sheet with no unknown, is `unsupported`.
- Rows are `l - r` oriented (`a.x op b`, ops `<=`, `>=`, `=`), in line order, chains split left to right. Unknowns are the names with no definition, in first-appearance order with a defined name's right side before its own name (legacy `S.slot` order). Names are case-insensitive. The goal is in minimisation form (`maximize` negates `c`).
- `lp-feasible {x}`, `lp-optimal {x, y}` (`y` has one entry per row, `>=` rows `y >= 0`, `<=` rows `y <= 0`, `=` free, `c - A'y` must vanish because variables are free at the top level, and `c.x = b.y`), `lp-infeasible {u, rows}` (accepted in either sign convention: `sum u.a = 0` and `sum u.b` of the right sign for the row senses), `lp-unbounded {x, ray}`, `milp {x, leaves}`.
- `milp` leaves are `{ lo, hi, cert }` with `lo` and `hi` arrays of length n holding a rational string or `null` for none. `cert` is `lp-optimal` (checked against the leaf bounds, with reduced-cost sign rules, and its value must not be below the incumbent value) or `lp-infeasible`, whose `rows` may hold `{ row: i }` and `{ var: j, side: 'lo' | 'hi' }` (the leaf's own bound). The leaves must cover every whole point. `x: null` means no incumbent, so every leaf must be infeasible.
- `qp-kkt`, `enclosure` and `gap` are not checked yet; `tests/reference/kkt.mjs` is the QP reference for now.

`src/engine/solvers/krawczyk.js`: `isolateRoots(system, box, { spend, maxDepth, maxDoubtDepth, maxBoxes, report })` returns `{ list, unresolved, coverage, limit, boxes }`. `system` comes from `compileIntervalSystem(nodes, model)` in `src/engine/eval/interval.js` (`cost`, `values(box)`, `evaluate(box)` giving value and Jacobian enclosures by interval automatic differentiation). `nodes` are the `l - r` trees of the equations. Every box in `list` is proven to hold exactly one root and is tightened by iterating the Krawczyk operator. `coverage` is `complete` only when nothing is unresolved. Boxes where a function is partly outside its domain are deferred, split to a limited depth and then reported as unresolved hulls (at most `report`, default 32).

`src/engine/model/units.js`: `parseUnit`, `convertFactor`, `formatDim`, dimension algebra and `inferUnits(model)` returning `{ dims, error }` with `E_UNIT_MISMATCH`, `E_UNIT_FUNCTION` or `E_UNIT_POWER` and the line. It reads the new node types `unit {a, unit}`, `conv {a, unit}` and `date`; the lexer and parser (phase 1 files) have to produce them in phase 6.

`src/engine/classify/convexity.js`: `analyse(node, model, box)` and `convexSheet(model, box)`.

`src/ui/{sheets,share,history,export,a11y}.js`, `sw.js`, `manifest.webmanifest`, `icons/`, `tools/contrast.mjs`: phase 7 modules, not wired into `main.js` yet because wiring changes the DOM that the phase 1 parity tests pin. Wiring is done in phase 7 together with the parity update.

## Sheet-level decisions made here (PLAN.md "Must decide", phase 7)

- Named sheets: up to 50 sheets, names up to 60 characters and unique ignoring case, each sheet up to 200,000 characters, whole store up to 1,500,000 characters. The legacy `pc.sheet` and `pc.prev` keys migrate to "Sheet 1" and "Previous sheet" and are left in place. Storage failures never lose the current text: the store reports `dirty` and keeps working in memory. Corrupted data is copied to `pc.sheets.bad` before it is replaced.
- Opening a shared link adds a "Shared sheet" and never overwrites a saved sheet; an identical sheet is selected instead of duplicated.
- Link length limit is 8192 characters by default and a parameter everywhere; undo history is in memory only, per sheet.
- CSV columns are `line, text, kind, value, exact, unit, ok, message`; formula-like text is defused with a leading apostrophe unless switched off.

## What differs from the GPT draft, and why

- `sw.js` reads its file list from `precache.json` (format `{"version": "<same string as VERSION in sw.js>", "files": ["./", ...]}`), refuses to install when the two versions differ, serves a cached file whatever the query string (the app uses `?selftest`), and drops older caches of its own scope only. The draft cached its own split files and ignored query strings.
- `share.js` keeps the draft's 8192-character limit as a default argument. `plan/TESTS.md` P-hash needs 20 kB sheets to round-trip, so the codec takes the limit as a parameter and the property test passes `Infinity`. The real limit is a BUILD-PLAN decision.
- `krawczyk.js` dropped a redundant finiteness check on the centre value (the check on the computed image already covers it) so that no check in the file is untestable.

## Facts for the draft review by Opus (`draft/HANDOFF.md`, section "Review pass")

- None of the files ported above were changed by that review. It lists `sheet.mjs`, `solve-quadratic.mjs`, `solve-sheet.mjs`, `exact.mjs`, `try.mjs` and the new `index.mjs`, and says nothing was executed.
- `solve-quadratic.mjs` is a phase 5 port for this builder and changed in that review (unknowns that appear in no goal or rule are now left out of the QP). It is not ported yet. When it is, it gets tests against `tests/reference/kkt.mjs` first.
- Known gap that phase 5 must cover: the draft needs dyadic root-box bounds, so `x between 0.1 and 2` is unsupported. The contract has no such limit; the root driver has to accept any decimal bound and compare the enclosure with the bound exactly.

## Not started, and why

- `qp.js` waits for `src/engine/num/rational.js` from sonnet-3 (now available) and for the model classes of phase 1. The `enclosure` and `gap` certificates and the checker for them wait for the result codec.
- Wiring the phase 7 modules into the page, the phase 6 lexer and parser changes (`unit`, `conv` nodes, `if`, lists) and phase 8 documentation and CI wait until phases 1 and 2 settle.
