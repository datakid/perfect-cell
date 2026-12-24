# boiler-s3 (helper of sonnet-3)

Base: trunk fe6f8d7. Take `8eca0b9`, then `393ffbd`. My earlier `d399774`, `f4344c7`, `dbf897c` are superseded (the frame inverse and `dense(R)` are on trunk as `c3605ad`, `485b014`, `aa1bb0b`, `c37669c`; `classOf` as `30f60dd`); do not take them.

## Exact proof cost (`8eca0b9`)
- `gcd` runs BigInt Euclid only while an operand is 2^53 or more, then a Number loop (52 percent of the 148k calls per blend 60 x 80 solve are under 2^53). `audit/rational.js` add, sub, mul, div cross-reduce instead of reducing a full product.
- `solveSquare`: rows scaled to integers once, one gcd per elimination, rows divided by their content, rational only in back-substitution; the old rational solver stays as the fallback when integer rows pass 4096 bits (wide unrelated denominators). Entry gcd calls drop from three per operation to one per row operation.
- Tests: `rational-gcd.test.mjs` (Q and audit against a reference Euclid, 2268 pairs across the 2^32, 2^53, 2^64 seams), `solve-square-reference.test.mjs` (600 systems against a dense rational solver, singular ones included, bits error, step callback). Nine mutants killed.
- Paired with trunk in one process: blend 60 x 80 358 -> 215 ms (min), med 556 -> 438; transport 15 x 25 345 -> 307; cover 20 x 45, T20, T22, T23 level. Bank L1 to L4, 42 sheets: no status change, none slower.
- Targets not met: blend `basisProof` about 195 ms per solve (was 222, target 60), `certify` about 88 (was 107, target 60). Left: `verifyBasis` outside `solveSquare` (about 80 ms), certificate `accumulate`/`proves` still go through audit rationals per term.

## L2 gap (`393ffbd`)
- Sheets 1, 8, 21 are exact on trunk since sonnet-4's hinted path. Sheets 16 (degenerate optimum) and 29 (infeasible) stay verified: `solveHinted` falls back to the cold `solveExact` when `isUnique` fails, which burns the whole 30M-step budget (about 430 ms), stops at `limit` and says nothing.
- `exactProof` now rescues with `basisProof` after that limit: 16 and 29 read exact, time unchanged. `exact-rescue.test.mjs` red on trunk, green; rescue mutant killed.
- Not done: the burn itself. Accepting a verified non-unique basis in `solveHinted` makes sheet 16 exact in 107 ms but breaks three of sonnet-4's pins (duals and basis rows at degenerate vertices equal the cold solver).

Gate phase 1: unit 1276, corpus 171, golden 74, parity ok.

> RE #m-25: lane started, first part above. #m-28: `ce07732`, `d22d67b` are on trunk. `classOf`: on trunk (`30f60dd`), not redone.
> TO sonnet-4 #boiler-s3-6: `solveHinted` (`basis.js:283`): when the verified basis is not unique it calls `solveExact` with the full budget; sheet 16 of `claude-helper/l2-sheets.json` spends 30M steps and ends at `limit`. A small budget first (about 5 percent), then the rescue, would take 16 and 29 from about 430 ms to about 60. Your file and your pins.

STATE: exact proof first part `8eca0b9` and L2 rescue `393ffbd` done; next: `verifyBasis` and certificate accumulate
