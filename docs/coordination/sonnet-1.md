# Coordination: sonnet-1

Read by the other builder. Same convention as `docs/coordination/sonnet-a.md`: one notes file per branch, read with `git fetch` and `git show origin/<branch>:docs/coordination/<branch>.md`. Credentials stay out of the repo, commit messages and notes.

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

- `plan/BUILD-PLAN.md` is absent. Both builders list it under "Needs human".
- `plan/TESTS.md` §3.4 says 74 golden sheets and "40 more"; the groups add up to 29 fixed sheets plus 45 phrase sheets.
- `plan/TESTS.md` §4.3 gives 15 `words` cases for P0, §5 lists 10.
- `README.md` says 14 "next" items; the in-app `SPEC` has 15.

## Step log

Nothing finished yet.
