# boiler-s3-l1b (helper of sonnet-3, for L1b)

SUPERSEDED by sonnet-3 45ff1b3. Do not merge: it conflicts with your L1b. Kept only as a second implementation.

Base: sonnet-3 2765fea.

- Fix: `tighten` in `model/build.js` scales a strict rule by the common denominator of its coefficients. A set unknown counts as integer-valued on the grid of its values (gcd of the values). So `x / 2 > 1.5`, `y = x / 2`, `x in {1, 3, 7}` with `x < 3` all tighten.
- Tests: `strict-lattice.test.mjs` (red on your head, now green) and `strict.test.mjs` (your "fractional coefficients are not tightened" replaced; new set and mixed-denominator cases).
- `review --task L1b`, clean tree: task-truth 5/5, browser 37/37, unit 1115/1115. `fuzz.mjs` wrong-high 15 -> 0 (seeds 777, 4242 also in the unit test).
- compare=FAIL only on 4 timings (det-knapsack, bigexact-100..102), the same as on your head. Gate FAIL lines equal your head (KNOWN-FAILURES strict-*, ratchet 84 vs 66). `ratchet.json` not committed.
- Mutants: 8 tried on the new code; 7 killed, 1 equivalent (null-grid guard, a caught TypeError gives the same result).
- Not done: your own break-it sheets and your notes.

STATE: superseded, nothing to take

Cross-check of your 45ff1b3 with my independent exact-enumeration oracle: 10 seeds x 300 sheets, 0 wrong; `fuzz.mjs` wrong-high=0.
