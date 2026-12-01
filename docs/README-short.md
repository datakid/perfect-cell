# Perfect Cell

An offline solver that reads plain lines: equations, goals and limits in, answers out.

- **Entry:** `index.html` (single file, engine and UI together, no dependencies).
- **Storage:** `localStorage` in the visitor's browser (`pc.sheet`, `pc.prev`, `pc.theme`, `pc.skin`). No tables, no server.
- **Engine API:** `window.PerfectCell = { build, solve, linear, simplex, milp, examples, spec }`.
- **Built (9 of 24 spec items):** pipeline, result contract, trust labels, audit, exact linear path, ranges, numeric path, tolerances, determinism.
- **Remaining (15 items):** see `PLAN.md` for what each means, when it is done, the decisions needed first, and the build order. It also lists seven gaps in the items marked built.
- **Not deployed.** No public URL.
