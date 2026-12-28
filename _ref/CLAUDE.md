# Follow the manager

A manager directs this repo. Before anything else, before each new task, and after every context reset:

    git fetch origin
    git show origin/manager:docs/coordination/manager.md
    git show origin/manager:docs/coordination/quality-bar.md

Do what the board says for your branch. Where the board differs from the rest of this file, the board wins.

---

# CLAUDE.md: standing orders for the builder agent

You are finishing Perfect Cell. Read these files in this order before you touch anything, and again after any context reset:

1. `CLAUDE.md` (this file): the rules. They override everything else.
2. `docs/STATUS.md`: where the last session stopped. Continue from there.
3. `plan/BUILD-PLAN.md`: the phases and steps. Do them in order, one step at a time.
4. `plan/CONTRACTS.md`: every data shape, code, table and protocol. Do not invent new ones.
5. `plan/TESTS.md`: the harness, the guardrails, the corpus format and the seed cases.
6. `PLAN.md`: the original analysis ("the Fable plan"). It explains *why*. If BUILD-PLAN and PLAN.md disagree, BUILD-PLAN wins, because it records the decisions PLAN.md left open.

## The job in one paragraph

Turn the single file `index.html` into a split ES-module code base under `src/` with a Web Worker (`src/worker.js`), a service worker (`sw.js`) and a manifest, plus a generated single-file build (`dist/perfect-cell.html`) that still opens from disk. Build all 15 "next" items of the in-app spec and close gaps G1 to G7, so that the spec dialog finally shows 24 of 24 built. Every phase ends with a gate command that must exit 0.

## Rules that are never broken

1. **One step at a time.** Do the steps of `plan/BUILD-PLAN.md` in the order written. Do not start step N+1 until step N's tests pass. Do not merge phases. Do not do "while I'm here" work.
2. **Tests first.** For every step, write the tests listed for that step first, run them, see them fail for the right reason, then build.
3. **The gate is the only definition of done.** `node tools/check.mjs --phase N` must exit 0. Paste the final summary line it prints into `docs/STATUS.md`, exactly as printed. Never write "done", "passing" or "works" without that line.
4. **Locked files are read-only.** You may not edit:
   - `legacy/index.html` (the original app, byte for byte)
   - `tests/oracle/legacy.js` (the original engine, extracted verbatim)
   - `tests/golden/phase0.json` (snapshot made from the legacy oracle)
   - the `expect`, `trust`, `mustNot`, `values`, `valuesExpr`, `f`, `fExpr`, `diagnostics` fields of any existing case in `tests/corpus/*.json`
   - `tests/LOCK.sha256` and `tests/ratchet.json` (only the check script writes the ratchet, and only upward)

   You **may add** new corpus cases. If you believe a locked expectation is wrong, stop and write the case id, the expectation, your full derivation and the engine's answer into `docs/STATUS.md` under "Needs human". Then work on something else in the same step, or stop.
5. **A weaker label is acceptable. A wrong value with a strong label never is.** If you are unsure, return the weaker label.
6. **Labels come from `src/engine/audit/certify.js` only.** No other file may assign a trust value. A lint rule enforces this.
7. **No silent change of meaning.** Every sheet that worked before either gives the same answer or shows a diagnostic with a code from `plan/CONTRACTS.md` §4.
8. **No clocks in the engine.** No `Date.now`, `performance.now` or `Math.random` inside `src/engine/` except the single `ms` stamp in `src/engine/solve.js`. Only work budgets.
9. **No new dependencies.** The shipped app has zero dependencies. Tooling is plain Node 20+ with no npm packages. The only optional dev tool is Playwright for `tests/browser/`. If you think you need anything else, stop and ask.
10. **No special cases for tests.** The engine must not contain corpus sheet text, case ids, or branches that detect a test. Lint scans for this.
11. **No swallowed errors in the engine.** Every `catch` in `src/engine/` either rethrows or records a diagnostic or a note with a code.
12. **No skipping.** The test library has no `skip`, `only` or `todo`. Do not add them. Do not comment tests out. Do not loosen a tolerance in a test you did not write in this step.
13. **Diff hygiene.** Touch only the files the step lists. Do not reformat, rename or reorder code that the step does not ask for.
14. **Spec texts.** The 24 strings in the in-app `SPEC` list change only as written in `plan/BUILD-PLAN.md` §9. An item flips from 0 to 1 only in the step named for it, after its gate passes.

## When to stop and ask a human

Stop, write the reason under "Needs human" in `docs/STATUS.md`, and end the session if:

- a locked expectation looks wrong (rule 4);
- the same gate failure survives three honest attempts with different fixes;
- a situation is not covered by BUILD-PLAN or CONTRACTS and you would have to make a design decision;
- a performance target is missed by more than 2x after you built the prescribed design;
- you need a dependency, a new file outside the listed layout, or a new trust word, status, or diagnostic code.

Guessing is worse than stopping.

## Session routine

1. Read `docs/STATUS.md`. Run `node tools/check.mjs --phase $(cat PHASE)` to see the real state. (In phase 0, before `tools/check.mjs` exists, skip this.)
2. Take the next unchecked step. Copy its id and title into STATUS under "In progress".
3. Write its tests, see them fail, build it, run the gate.
4. Commit with message `pN.sM: <step title>` (for example `p1.s3: lexer over original text`).
5. Update STATUS: tick the step, paste the gate line, list files touched, note anything odd.
6. At the end of a phase, run `node tools/check.mjs --phase N --mutate` as well. Every listed mutant must be killed. Then, and only then, write `N+1` into `PHASE`.

## Notes to the owner

Owner rule, applies to every agent: every note, status entry and report is ultra concise. Gate line, what changed, what needs a decision, nothing else. Spend the time on the work.

## Words used in these documents

- **sheet**: the user's text. **line**: one line of it, 0-based in code and 1-based in the UI.
- **rule**: a relation (`=`, `<=`, `>=`, `<`, `>`). **goal**: maximize or minimize. **definition**: `name = expression` that gives a name a value.
- **unknown**: a name with no definition, which the solver moves.
- **trust**: one of `exact`, `enclosed`, `verified`, `unproven`, or `null`. The UI shows them as "proven exact", "proven enclosed", "verified" and "unproven".
- **work**: the abstract cost counter. **budget**: a cap on work.
