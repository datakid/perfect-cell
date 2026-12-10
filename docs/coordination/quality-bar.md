# Quality bar

The baseline is `index.html` at commit `5960d9f`, the Fable 5.2 work from before the plan. It never moves. The result must be at least as good as it in answers, wording, trust labels, speed and looks. A plan document that asks for something worse loses.

## Every finished task

1. `node tools/check.mjs --phase $(cat PHASE)` prints PASS.
2. Every browser test passes.
3. The comparison prints `new=0` (commands below).
4. If the page changed: screenshots beside the baseline at 390, 768 and 1200, menus open and closed, light and dark, Sharp and Soft, looked at by you.
5. No loosened test or tolerance. The pixel limit in the legacy parity test is 64 and does not rise.
6. No code comments. No token in files, remote URLs, notes or commits.

## Comparison

```
git fetch origin
rm -rf /tmp/pcm && mkdir -p /tmp/pcm && git archive origin/manager docs/coordination | tar -x -C /tmp/pcm
node tools/build.mjs
node /tmp/pcm/docs/coordination/compare.mjs
```

It takes about 3 minutes. Timings vary with machine load, so rerun once before acting on a lone `time` line. It checks what is on screen for 140 sheets, time to answer, header height and sideways scroll at five widths, and page errors. It does not check colour, spacing, motion, keyboard use or print; rule 4 and the browser tests cover those.

`NEW` lines are regressions until the manager says otherwise. If one is an intended change, put it in your notes with the reason, keep it off the trunk and carry on with your next task. Only the manager edits `accepted.json`.

## Release to main

Only the manager signs off. It needs `compare.mjs --release` to print PASS (`open=0`) and a printed gate line for every phase being released.

## Known gaps, 2026-12-10

| Task | Gap against the baseline |
|---|---|
| S2 | Linear sheets say "verified" where the baseline says "proven" |
| S0 | `det-knapsack` answers in about 1000 ms, baseline about 515 ms. Cause: the progress meter |
| A1b | "appears only once" on ordinary sheets; three notes lost their full stop |
| A1c | On sheets with many equally good answers, `sonnet-a` picks points far from the start (x = 28.3, baseline 0) |
| I1b | The header is taller than the baseline at 320, 360, 390 and 768 |
| A1d | On `sonnet-a`, `det-wholecurve` and `det-chain` answer 1.4 to 2 times slower than the baseline |
