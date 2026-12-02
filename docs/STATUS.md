# STATUS

Branch: `sonnet-a`. Phase: 0 (gate passes, `PHASE` stays 0 until phase 1 can start, see "Needs human").

## In progress

Nothing. Phase 0 is complete. Phase 1 is blocked on `plan/BUILD-PLAN.md`.

## Done

Step names are this builder's own, because `plan/BUILD-PLAN.md` is not in the delivered snapshot. Content comes from `plan/TESTS.md` sections 1 to 5.

- [x] p0.s1 legacy copy, oracle extractor, test library, golden sheets, golden snapshot, `allowed.json`
- [x] p0.s2 reference solvers `hp.mjs` and `brute.mjs`, seed corpus (66 cases), `tools/check.mjs`, `tools/lint.mjs`, `tools/mutate.mjs`, lock, ratchet, known legacy failures, unit tests for all of it

Gate, exactly as printed:

```
CHECK phase=0 lint=ok unit=80/80 props=0/0 corpus=66/66 (warn 0, expected-fail 5) golden=74/74 parity=na lock=ok ratchet=61>=61 RESULT=PASS
MUTATE phase=0 killed=0/0 RESULT=PASS
```

Negative checks run by hand on throw-away copies, each ended in `RESULT=FAIL`: edited `allowed.json`; weakened a case value; weakened a case severity; edited the oracle; edited the legacy copy; edited the test library; added a comment to a tool; added a skipped test; emptied a test file; shortened the known-failure list; added a non-`adv`/`words` id to it; tampered with the golden snapshot; deleted a unit test; ran phase 1 with no engine. Eight hand mutations of `tools/check.mjs` are each caught by a unit test.

Files touched: `package.json`, `PHASE`, `legacy/index.html`, `tools/{extract-legacy,snapshot,check,lint,mutate}.mjs`, `tests/lib/t.mjs`, `tests/oracle/legacy.js`, `tests/reference/{hp,brute}.mjs`, `tests/corpus/*.json`, `tests/golden/{sheets.txt,phase0.json,allowed.json}`, `tests/unit/*.test.mjs`, `tests/{LOCK.sha256,ratchet.json,mutants.json}`, plan documents, notes.

Known legacy failures on the oracle (locked): `adv-001`, `adv-002`, `adv-004`, `words-003`, `words-004`. They are expected to fail now and are required to pass from phase 1.

## Needs human

1. `plan/BUILD-PLAN.md` and the original `docs/STATUS.md` are missing from the snapshot (the zip holds `CLAUDE.md`, `AGENTS.md`, `PLAN.md`, `plan/CONTRACTS.md`, `plan/TESTS.md`, `index.html`, `docs/README-short.md`). `CLAUDE.md` makes BUILD-PLAN the authority on step order, the 24 spec strings (section 9) and the decisions `PLAN.md` left open. Phase 1 does not start until it is supplied, or a human says to derive the steps from `PLAN.md` section 4 and `CONTRACTS.md`.
2. `tools/check.mjs` is locked. Phase 1 needs it extended (golden comparison for the new engine with the bit, close and ulp strengths of `TESTS.md` 3.4, and bundle parity). That is a relock: `node tools/check.mjs --relock-tool tools/check.mjs`, with old and new hash pasted here.
3. Two seed sheets differ from `plan/TESTS.md` section 5. `nlp-003` and `nlp-006` begin `minimize (`; the legacy parser refuses a goal whose expression starts with a bracket (`(?!\()` in `prep`) and reads the line as a plain value, so the sheet comes back `free`. They are written `minimize 1 * (...)`, same mathematics and same hand answers. The original form is covered by `adv-004`, which fails on the oracle for this reason and must pass from phase 1. If the original text is wanted, the two cases must be edited and re-locked by a human.
4. `words-009` (`5% of price`) has no trust expectation. Its status is `calc`, and `CONTRACTS.md` 3.3 rule 1 gives `calc` no trust, so `verified` could never hold in the new engine.

## Observations (decisions inside the written rules, no human needed unless disputed)

- `check.mjs` hashes four more case fields than `TESTS.md` 3.1 lists: `family`, `valuesWhen`, `noDiagnostics`, `severity`. Without them a case could be weakened (a status that never occurs in `valuesWhen`, `severity` set to `warn`) without touching a locked field.
- `WRONG-PROVEN` is fatal, except for a known legacy failure on the oracle in phase 0, where it is printed as `legacy WRONG-PROVEN <id>`. Otherwise `adv-008`-style cases could never be listed as expected failures.
- `lint` rule L2 allows up to two `performance.now` reads in `src/engine/solve.js`: one stamp before and one after is needed to report `ms`.
- `tests/lib/t.mjs` has one export beyond `TESTS.md` section 2, `count()`; `run()` empties the registry after running. The summary line gains `expected-fail N` while the oracle has known failures.
- Lint adds rule L15: no comments in any code file (user rule). `legacy/index.html` is the only exception; the oracle has none. The one CSS comment in the legacy stylesheet is dropped when the CSS moves in phase 1.
- Inconsistencies in the plan documents: section 4.3 says the P0 seed is 65 cases and later 66 (section 5 lists 66); 15 `words` cases versus 10 listed; `README.md` says 14 next items and the in-app `SPEC` has 15; the 74-sheet count reconciles as 29 fixed plus 45 phrase sheets. Section 5 was followed.
- The legacy parser misreads `minimize (...)` (see 3) and `sqr(x)`, and returns `unbounded`/`proven` for `y <= min(x, 5000)`; the snapshot records all of it. G1 is confirmed on the oracle.

## Next

Phase 1 once item 1 is settled. The `gpt-6.2-sol-draft` branch has drafts for `expression`, `polynomial`, `differentiate`, `audit` and `extract`; each is ported only after unit tests written against an independent reference.
