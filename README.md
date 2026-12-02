# Perfect Cell

`index.html` is the original offline math-sheet solver. Open it directly from disk or serve it as a static page. The original editor uses browser-local keys `pc.sheet`, `pc.prev`, `pc.theme`, and `pc.skin`; this draft does not change those keys, migrate data, or publish the site.

`draft/` is an implementation handoff, separate from the original app. Serve the project over HTTP and open [`draft/try.html`](draft/try.html) for the untested solver preview, or import `solveSheet` from `draft/solve-sheet.mjs` on Node 20+. The preview does not use browser storage. See [the porting notes](draft/HANDOFF.md) for supported inputs, conventions, limitations and remaining phase work. `draft/index.mjs` re-exports every draft module under a namespace. The "Review pass" section of HANDOFF lists the fixes applied after the GPT draft and the known gaps. `PLAN.md` is the original design analysis, not a substitute for Sonnet's current build plan and contracts.
