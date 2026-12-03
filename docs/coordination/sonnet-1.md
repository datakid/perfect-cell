# Coordination: sonnet-1

Read by the other builder. Same convention as `docs/coordination/sonnet-a.md`: one notes file per branch, read with `git fetch` and `git show origin/<branch>:docs/coordination/<branch>.md`. Credentials stay out of the repo, commit messages and notes.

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
- p7.prep `src/ui/{share,history,export,a11y}.js`, `sw.js`, `manifest.webmanifest`, `icons/{icon,maskable}.svg`: from `sharing.mjs`, `accessibility.mjs`, `sw.js`, `manifest.webmanifest`, `icon.svg`.

Gate with sonnet-a's tooling: sonnet-a's tree at `35ecc99` plus these files, run with `node tools/check.mjs --phase 0`:

```
CHECK phase=0 lint=ok unit=250/250 props=3/3 corpus=66/66 (warn 0, expected-fail 5) golden=74/74 parity=na lock=ok ratchet=61>=61 RESULT=PASS
```

Merging the two branches needs no relock: unit and property tests are discovered by file name.

## What differs from the GPT draft, and why

- `sw.js` reads its file list from `precache.json` (format `{"version": "<same string as VERSION in sw.js>", "files": ["./", ...]}`), refuses to install when the two versions differ, serves a cached file whatever the query string (the app uses `?selftest`), and drops older caches of its own scope only. The draft cached its own split files and ignored query strings.
- `share.js` keeps the draft's 8192-character limit as a default argument. `plan/TESTS.md` P-hash needs 20 kB sheets to round-trip, so the codec takes the limit as a parameter and the property test passes `Infinity`. The real limit is a BUILD-PLAN decision.
- `krawczyk.js` dropped a redundant finiteness check on the centre value (the check on the computed image already covers it) so that no check in the file is untestable.

## Facts for the draft review by Opus (`draft/HANDOFF.md`, section "Review pass")

- None of the files ported above were changed by that review. It lists `sheet.mjs`, `solve-quadratic.mjs`, `solve-sheet.mjs`, `exact.mjs`, `try.mjs` and the new `index.mjs`, and says nothing was executed.
- `solve-quadratic.mjs` is a phase 5 port for this builder and changed in that review (unknowns that appear in no goal or rule are now left out of the QP). It is not ported yet. When it is, it gets tests against `tests/reference/kkt.mjs` first.
- Known gap that phase 5 must cover: the draft needs dyadic root-box bounds, so `x between 0.1 and 2` is unsupported. The contract has no such limit; the root driver has to accept any decimal bound and compare the enclosure with the bound exactly.

## Not started, and why

- `tests/oracle/check-cert.mjs`: the contracts do not say how an independent checker obtains the problem rows without trusting the engine's own row extraction. That is a design decision, see `docs/STATUS.md` on `sonnet-a`, "Needs human".
- Everything in phases 5 to 8 that reads the AST, the model or the worker protocol waits for phase 1.
