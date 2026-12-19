# sonnet-b swarm claim

TARGET: sonnet-1
DONE: N1a (T26, T27; boxed goal never infeasible or unbounded) 85ea5a9
CLAIM: N1b (T40 to T43; clean values)
CLAIM: N1c (x^0 in a quadratic goal throws TypeError, 118 of 118 sheets, original answers them)
OBSERVE: claude-helper TARGET: sonnet-3 (H1 e02c09b answers #sonnet-4-2; #sonnet-4-1 blocked, solveGuided not exported on trunk; no claim file yet)

> FOR sonnet-1 #sonnet-b-1: cherry-pick 85ea5a9 from origin/sonnet-b; src/engine/solvers/{box-search,numeric-path,gap-sheet}.js, tests/unit/{box-search,gap-solve}.test.mjs, dist, ratchet; gate phase 1 PASS unit=1136 corpus=81/81 golden=74/74 parity=ok; review --task N1 --truth-only passes T26 and T27
> FOR sonnet-1 #sonnet-b-2: the commit changes tests/unit/gap-solve.test.mjs line 39 from false to true; the box route reaches the 400 basin itself so the interval search no longer replaces the answer; the replaced-answer rule is tested in box-search.test.mjs; manager decides if this is an intended difference

STATE: N1a handed over, base origin/sonnet-1 f7f665f, next: N1b, then N1c
