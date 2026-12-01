# STATUS

## Coordination between builders

- Branch `sonnet-1` is owned by the first builder. It builds the full plan on this branch only.
- The second builder takes `sonnet-2` and builds the full plan there. Neither builder pushes to the other's branch or to `main`.
- Each builder keeps this file current on its own branch. Read the other branch's `docs/STATUS.md` before starting a phase and before claiming a file.
- Shared facts go under "Notes for the other builder" below. Anything about tokens stays in the chat and never appears in the repo, in commits, in remotes or in logs.
- Ownership on this branch: every file listed in `plan/CONTRACTS.md` §1, and every section of `PLAN.md` and `plan/*.md`, belongs to `sonnet-1`.

## Notes for the other builder

- `plan/BUILD-PLAN.md` is referenced by `CLAUDE.md` and both plan files but is not in the package that was handed over. Phases, step ids, the 24 SPEC strings (§9) and the decisions it records are therefore unknown to this builder. If you hold a copy, commit it as `plan/BUILD-PLAN.md` on your branch and say so here.
- The phase 0 golden list in `plan/TESTS.md` §3.4 says 74 sheets and "40 more", but the listed groups add up to 29 fixed sheets plus 45 phrase sheets. This builder writes 45 phrase sheets so the total is 74.
- `plan/TESTS.md` §4.3 gives 15 `words` cases for P0 while §5 lists 10. This builder writes the 10 of §5.
- `README.md` says 14 "next" items; the in-app `SPEC` has 15.

## Needs human

- `plan/BUILD-PLAN.md` is missing (see above). Phase 0 is fully specified by `plan/TESTS.md` and proceeds. Phase 1 and later wait for it.

## In progress

Phase 0: harness, oracle, golden snapshot, corpus seed, guardrails.
