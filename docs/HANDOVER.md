# Handover (manager), 2026-12-14

## Where things are

- `trunk` at fd49d17 is the integration branch and is pushed. Working tree was clean at handover.
- `main` is untouched (5960d9f plus pointer commit 8d7224e). Do not merge trunk into main without the manager's sign-off.
- `manager` holds the board (`manager.md`), the quality bar (`quality-bar.md`) and the comparison script (`compare.mjs`, `accepted.json`).
- The baseline for every comparison is `index.html` at 5960d9f (Fable 5.2 work). It never moves.

## Done on trunk

- Phase 1 gate passes: unit 1058, props 29, corpus 69, golden 74, lock ok, ratchet ok. Browser tests 34/34. Comparison against baseline: 144 sheets, new=0, open=0.
- Exact proofs: linear (`lp-optimal`, `lp-infeasible`), whole numbers (`milp` leaf certificates), convex quadratic (`qp-kkt`, Hessian checked as PSD).
- Conflicts for impossible sheets name lines; tight optimal rules get "what one more is worth".
- Language: dates, lists and ranges, tab-separated tables, `if/then/else`, sets `x in {...}` (hidden whole-number selectors), strict inequalities (whole numbers tightened, real tight ones "approached, not reached").

## Not done

- Units (`src/engine/model/units.js` has inference, not wired to parse, display or solve). Contract §10.4 and §10.5. Next task.
- Nonlinear root enclosures (`enclosure` certificate) and gap proofs for convex non-quadratic goals: sonnet-1, tasks I5b and I5c.
- `budget N` line and Errors pass (every E_/W_ code gets a fix or a reason): sonnet-3, S3 and S4.
- Corpus growth to 300 (sonnet-a, A4) and running all phase gates per head (A5).
- Phases 2 to 8 gates have not been run as official gates. `PHASE` is 1.
- Speed: 200 ms target for 500 x 2000 is missed (3.7 s cover, 8.2 s sparse). Owner decision still open.
- A1d: `det-wholecurve` slower on its first solve than the baseline.
- I1b and S2 items are closed; see manager.md.

## Rules for the next manager

1. Every branch merges trunk before starting. Only the manager pushes trunk.
2. Run `node tools/check.mjs --phase $(cat PHASE)` and `compare.mjs` on every trunk head before saying anything is done.
3. Never put the GitHub token in a file, commit, URL or message. It was pasted into chat early on; the owner has been told to revoke it. Remind the owner to revoke it if it is still live.
4. Nothing goes to main without the owner's "ship it".
5. Reports to the owner are short and about the product. Agent status goes in the repo, not in chat.

## Owner directive (binding for every future manager and agent)

- The manager owns the plan. Before each task the manager checks it against the plan document and the spec in `src/data/spec.js`. Anything in the plan not built, tested and gated is open, and nothing is reported done until it is.
- Each phase must pass its own gate (`node tools/check.mjs --phase N` printing PASS, plus browser tests and the comparison) before the next phase starts. No phase is skipped, and no gate is loosened to make a phase pass.
- Every agent has its own branch (sonnet-a, sonnet-1, sonnet-3) and access to the repo files and the docs/coordination folder. Agents read the board and the handover from the repo, not from chat.
- The manager does not build features that belong to an agent. It reviews, merges green heads and assigns work.
- The word "astra" in the owners brief is not defined in the repo. The next manager must ask the owner what it refers to before acting on it.
- Reports to the owner are short and about the product.


## Branch astra (owner-pushed, reviewed 2026-12-14)

- Head 6fb3924, two commits on top of main (8d7224e). It is not based on trunk. Its own tests pass: engine 21/21, analysis 4/4.
- It has no PHASE file, no tools/check.mjs, no tests/golden, and no lock. The phase gate cannot run on it.
- Run against the baseline comparison with trunk sheets: 144 sheets, 113 new differences, 2 open. Most are labels that drop "proven" to "verified" or "unproven" on sheets the baseline proves, changed or missing notes, and slower whole-number sheets (det-wholecurve 83 vs 29 sub-problems).
- It contains conflict detection, repairs, sensitivity and budget limits. These overlap trunk (conflict lines and rule prices are on trunk) and budget N is task S3.
- Decision: astra is NOT merged. Its valid pieces are ported onto trunk one at a time, each with its gate, starting with budget N (sonnet-3, S3) and repairs (Errors pass, S4). Nothing from astra lands without a comparison line showing new=0 for that piece.
- Question for the owner: confirm the owner wants astra treated as a source of ideas and tests, not as a branch to merge.

