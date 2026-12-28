# TESTS.md: harness, guardrails, corpus

Everything here is built in phase 0 before any engine change. The builder may add tests. The builder may not weaken, skip or delete them (CLAUDE.md rules 4 and 12).

---

## 1. Commands (all plain Node 20+, no npm packages)

| Command | What it does | Exit code |
|---|---|---|
| `node tools/check.mjs --phase N` | lint → unit → props → corpus (for N) → golden → bundle parity → lock check → ratchet. Prints one summary line. | 0 only if all pass |
| `node tools/check.mjs --phase N --mutate` | the above, then mutation testing (§7) | 0 only if every mutant listed for phases ≤ N is killed |
| `node tools/check.mjs --browser` | Playwright tests in `tests/browser/` against `dist/perfect-cell.html` (file://) and `node tools/serve.mjs` (http) | 0 if pass; prints `BROWSER SKIPPED: playwright not installed` and exits 3 if missing |
| `node tools/bench.mjs` | scale benchmark (P4), writes `tests/bench/last.json` | 0 if targets met |
| `node tools/contrast.mjs` | AA contrast over the token table (P7) | 0 if all pairs ≥ 4.5 (3.0 for non-text) |
| `node tools/build.mjs` | bundle `dist/perfect-cell.html`, `precache.json` | 0 |
| `node tools/snapshot.mjs` | P0 only: writes `tests/golden/phase0.json` from the legacy oracle. Refuses to overwrite an existing file. | 0 |

Summary line format, exactly:
`CHECK phase=N lint=ok unit=412/412 props=9/9 corpus=187/187 (warn 3) golden=74/74 parity=ok lock=ok ratchet=187>=180 RESULT=PASS`
Any failure prints `RESULT=FAIL` and the first 20 failure lines above it.

A phase gate also requires `node tools/check.mjs --browser` to exit 0 for phases that list browser tests. If Playwright is not installed, the builder writes `BROWSER SKIPPED` in STATUS under "Needs human" and the phase is not closed.

---

## 2. Test library (`tests/lib/t.mjs`, ~80 lines)

```
export function test(name, fn)              // registers; fn may be async
export function eq(a, b, msg)               // deep strict equal; numbers via Object.is
export function near(a, b, tol, msg)        // |a-b| <= tol * max(1, |b|)
export function ok(cond, msg)
export function throws(fn, pattern, msg)
export function bits(a, b, msg)             // Object.is on every element of two number arrays
export async function run()                 // runs all registered tests, prints "name ... ok|FAIL", returns {pass, fail}
```
No `skip`, `only`, `todo`, retries, or timeouts that pass on expiry. `check.mjs` imports every `tests/unit/*.test.mjs` and `tests/props/*.test.mjs` and fails if any file registers zero tests.

---

## 3. Guardrails (anti-shortcut machinery, all built in P0 step 0.6)

### 3.1 Lock file
`tests/LOCK.sha256` lists SHA-256 of: `legacy/index.html`, `tests/oracle/legacy.js`, `tests/golden/phase0.json`, `tests/golden/allowed.json`, `tests/lib/t.mjs`, `tools/check.mjs`, `tools/lint.mjs`, `tools/mutate.mjs`, `tests/mutants.json`, and for every corpus case the hash of its canonical locked fields (§4.2). `check.mjs` recomputes and fails with `LOCK VIOLATION <path or case id>` on any difference. New corpus cases are added to the lock by `node tools/check.mjs --lock-new`, which only **appends** entries for ids not already present and refuses to change existing ones.

Changes to locked tooling (for example a new lint rule in a later phase) are done only where BUILD-PLAN tells you, by running `node tools/check.mjs --relock-tool <path>` which prints the old and new hashes; paste both into STATUS.

### 3.2 Ratchet
`tests/ratchet.json`: `{"corpusPass": n, "corpusTotal": m, "unit": k}`. Written by `check.mjs` after a passing run: values only go up. A run whose pass count is below the ratchet fails with `RATCHET <name> <now> < <before>`.

### 3.3 Lint (`tools/lint.mjs`, regex and small tokenizer, no packages)
| Id | Rule |
|---|---|
| L1 | `trust` assignment (`trust\s*[:=]` or `.trust =`) only in `src/engine/audit/certify.js` and `src/engine/result.js` (field declaration with `null`). |
| L2 | No `Date.now`, `new Date(` (except `src/engine/model/lang.js` P6 for UTC date arithmetic from literals, using `Date.UTC` only), `performance.now` (except one in `src/engine/solve.js`), `Math.random` anywhere in `src/engine/`. |
| L3 | No `document`, `window`, `localStorage`, `navigator` in `src/engine/`. |
| L4 | `src/engine/audit/evaluate.js` and `residual.js` import nothing from `src/engine/eval/`, `src/engine/solvers/`, `src/engine/num/` (they may import `parse/ast.js` constants only). |
| L5 | `tests/oracle/check-cert.mjs` imports nothing from `src/`. |
| L6 | No string literal in `src/` longer than 12 characters that also appears in any corpus `sheet` field, except phrase-table entries, keyword lists, example texts in `src/data/examples.js`, and diagnostic messages. |
| L7 | No identifiers `caseId`, `corpus`, `golden`, `selftest`, `webdriver` in `src/engine/`. |
| L8 | Every `catch` in `src/engine/` contains `throw`, `diag(` or `note(`. |
| L9 | No `skip`, `.only`, `todo`, `xit`, `xtest` in `tests/`. No commented-out `test(` lines. |
| L10 | Module syntax subset (CONTRACTS §1). |
| L11 | No file in `src/` over 600 lines. |
| L12 | No `eval(`, `new Function(`, `innerHTML` with a value that did not pass through `esc(` on the same expression (heuristic: `innerHTML\s*=` lines must contain `esc(` or a variable built by a function in `src/ui/` whose name ends in `Html`). |
| L13 | No `console.log` in `src/` (use nothing; tests print). |
| L14 | No imports from `legacy/` or `tests/` in `src/`. |

### 3.4 Golden snapshot (P0)
`tests/golden/sheets.txt`: 74 sheets separated by lines `=== <id>`. Contents (write exactly these groups; the builder writes the sheets as specified):
- `ex1`..`ex7`: the seven examples, verbatim from `EX`.
- `core1`..`core5`: the five `[coretest]` sheets from legacy line 833.
- `tol1`..`tol7`: the seven `[toltest]` sheets from legacy line 835.
- `det-chain`, `det-knapsack`, `det-wholecurve`: from legacy line 836, generated with the same code.
- `g1-kink`: `y <= min(x, 5000)\nmaximize y`
- `g7-sqr`: `sqr(x) = 4`
- `g7-cur`: `cost = $5\ntotal = cost * 3`
- `g7-above`: `above = 3\ny = above + 1`
- `g7-typo`: `price = 10\nprofit = pirce * 3\nmaximize profit\nprofit <= 100`
- `g7-arity`: `y = sqrt(4, 9)`
- `g3-whole`: a numeric whole-number sheet: `x, y are whole\nx^2 + y^2 <= 10.5\nmaximize x*y + 0.3 x`
- 40 more: for each of these phrase forms one sheet: every phrase-table row (§CONTRACTS 5.3) used once, `make … as large as possible`, `make … as small as possible`, `by varying`, `changing`, `solve for`, `what is x?`, `x = ? 5`, `x = 5 ?`, `integer x`, `x is an integer`, `x are whole numbers`, `between … and …`, `5% of price`, `price squared`, chained `0 <= x <= 10`, `=<`, `=>`, `==`, unicode `≤ ≥ × ÷ −`, implicit multiplication `2(x+1)`, `(a)(b)`, `2x`, `3 %`, comments `#` and `//`, a definition cycle `a = b + 1\nb = a / 2`, a redefinition `x = 1\nx = 2`, two goals, auto-free (`price = 12\nprofit = price*(20-price)\nmaximize profit`), empty sheet, whitespace only, `tolerance = 5\ny = tolerance*2`, `pi = 3\ny = pi*2`, `e*2`.

`tools/snapshot.mjs` runs the oracle (`tests/oracle/legacy.js`) on each sheet and writes per sheet: `status, trust (legacy word), x (as hex of each double via DataView), E (hex), f (hex or null), resid (hex), notes, method, work, nodes, runs, ranges, unique, alts.length, err, out kinds`.

`tests/golden/allowed.json` (LOCKED, written in P0 by the builder exactly as below, then never edited):
```
{
 "g1-kink":       {"status":"optimal","trustNot":["exact","enclosed"],"values":{"y":5000},"reason":"G1"},
 "g7-sqr":        {"error":"E_UNKNOWN_FUNCTION","line":1},
 "g7-cur":        {"warning":"W_CURRENCY_IGNORED","line":1},
 "g7-above":      {"error":"E_RESERVED_WORD","line":1},
 "g7-typo":       {"warning":"W_NAME_USED_ONCE","line":2,"fixInsert":"price"},
 "g7-arity":      {"error":"E_FUNCTION_ARITY","line":1},
 "g3-whole":      {"residMax":"tol.audit","ifTrust":"verified"}
}
```
Golden comparison rule in `check.mjs`:
- For ids in `allowed.json`: check only the listed facts.
- For every other id the comparison has three strengths, chosen per sheet by the **legacy** `method` in the snapshot:
  - **bit** (legacy status `calc`, `false`, `ask`, `free`, `empty`, or method `exact simplex…`): status identical, x, E and f bit-identical (`Object.is`).
  - **close** (legacy method `Levenberg–Marquardt…` or `augmented Lagrangian…`): until step 1.7 bit-identical; from step 1.7 (exact derivatives change the iterates) status identical and x, f within 1e-6 relative.
  - From P3, **bit** sheets on the linear path may differ by at most 4 ulp where an exact rational replaced a float; the output marks them `~ulp`.
- Trust mapping for non-allowed ids: legacy `proven` → new `exact` or `verified` accepted in P1–P2, `exact` required from P3 for linear sheets whose literals are all rational; legacy `local` → new `unproven`, or stronger only if the new result carries a certificate accepted by `tests/oracle/check-cert.mjs` (P3+) or the case is listed in `allowed.json`.
- Notes: identical text after removing notes whose legacy text moved to a diagnostic code (`Strict < and > are treated as ≤ and ≥.` → I_STRICT_AS_NONSTRICT, `Nothing marked free. Moved …` → I_AUTO_FREE). New notes with codes are allowed.
- `err` line identical, except for ids in `allowed.json`.
- From P6: the 40 phrase sheets must still give identical status and values (G-rule 6 of PLAN.md).
- `work`, `ms`, `method` text are not compared.

### 3.5 Bundle parity
`check.mjs` runs the corpus twice: once importing `src/engine/index.js`, once evaluating the engine section extracted from `dist/perfect-cell.html` (between `/*ENGINE-BEGIN*/` and `/*ENGINE-END*/`) in a `node:vm` context. Results must be identical as JSON (excluding `ms`). Fails with `PARITY <case id>`.

### 3.6 Reference independence
Expected values in the corpus come from `tests/reference/` solvers or hand derivation, never from `src/`. `tests/reference/*.mjs` may not import `src/` (lint L5 extended to this folder). The `source` field of each case says which.

---

## 4. Corpus

### 4.1 Case format (`tests/corpus/<family>.json`, an array)
```
{
 "id": "lp-001",                       // family prefix + 3 digits, unique
 "phase": 0,                           // first phase in which it must pass
 "family": "lp",
 "sheet": "x + y = 10\nx - y = 2",
 "expect": "solved",                   // status, or an array of acceptable statuses
 "valuesWhen": "optimal",              // optional: check values/f only when status equals this
 "trust": "exact",                     // minimum acceptable trust (weaker fails; stronger passes)
 "mustNot": ["exact"],                 // trusts that fail the case (overrides "trust"); "must not claim" cases
 "values": {"x": 6, "y": 4},           // by display name; omitted names not checked
 "valuesQ": {"x": "6"},                // (P3+) exact strings, compared exactly
 "valuesExpr": {"x": "sqrt(2)"},       // evaluated by tests/reference/hp.mjs
 "f": 12, "fExpr": null,
 "tol": 1e-7,                          // relative, per case. Default when omitted: 1e-9 for families lp, lpd, milp, qp, inf, sens; 1e-6 for all others
 "diagnostics": [{"code":"W_NAME_USED_ONCE","line":2}],   // must be present (subset match on code+line)
 "noDiagnostics": true,                // optional: none of severity error/warning allowed
 "extra": {"ranges": {"x":[0,10]}, "unique": false, "conflict": [2,3], "attained": false, "roots": 2, "coverage":"complete", "gapMax": 1e-6, "price": {"line": 3, "value": 3.2}, "altsMin": 1, "valueSet": {"a":[3,7]}, "fixLine": 6, "fixInsert": "425"},
                                        // valueSet: the answer's value for that name is within tol of one member
                                        // ALL line numbers in corpus files and allowed.json are 1-based (as the user sees them)
 "source": "hand: x=(10+2)/2",         // or "ref:vertex", "ref:brute", "ref:hp", "ref:kkt-hand"
 "severity": "block"                   // "block" (default) or "warn": a warn case failing only on trust prints a warning
}
```
Locked fields (hashed): `id, sheet, expect, trust, mustNot, values, valuesQ, valuesExpr, f, fExpr, tol, diagnostics, extra, phase`.

### 4.2 Pass rule
A case passes when: status equals `expect`; trust rank ≥ `trust` and trust not in `mustNot`; every value within `tol`; every `valuesQ` exactly equal; every expected diagnostic present; `noDiagnostics` holds; every `extra` fact holds. A case whose value is wrong while trust is `exact` or `enclosed` prints `WRONG-PROVEN <id>` and fails the whole run regardless of severity.

### 4.3 Families and counts (final, 300+)
| Family | Prefix | Final count | Seeded in | Source |
|---|---|---|---|---|
| Linear, continuous | lp | 50 | P0 (20), P3 (+15), P4 (+15) | hand / ref:vertex |
| Linear degenerate & cycling | lpd | 15 | P3 | hand (Beale, Kuhn examples) |
| Whole numbers linear | milp | 35 | P0 (10), P3 (+10), P4 (+15) | ref:brute |
| Roots (square systems) | root | 35 | P0 (10), P5 (+25) | hand / ref:hp |
| Nonlinear goals | nlp | 30 | P0 (8), P5 (+22) | hand / ref:hp |
| Quadratic goals | qp | 20 | P5 | ref:kkt-hand |
| Convex | cvx | 10 | P5 | hand |
| Non-convex traps | trap | 15 | P5 | hand (multiple local optima) |
| Adversarial must-not-claim | adv | 25 | P0 (8), P1 (+7), P3 (+5), P5 (+5) | hand |
| Errors & diagnostics | err | 40 | P1 (30), P2 (+2), P6 (+8) | hand |
| Explain infeasible | inf | 10 | P3 | hand |
| Sensitivity | sens | 10 | P3 | hand |
| Units | unit | 20 | P6 | hand |
| Language | lang | 25 | P6 | hand |
| Plain words (legacy phrases) | words | 15 | P0 | golden |
| **Total** | | **355** | | |

The P0 seed (65 cases) is written in full in §5. Later seeds are specified per step in BUILD-PLAN with at least the listed must-have cases.

### 4.4 Reference solvers (`tests/reference/`)
- `vertex.mjs`: LP by enumerating all vertices in rationals (n ≤ 6, m ≤ 12). Own rational code (≈ 60 lines), not `src/engine/num/rational.js`.
- `brute.mjs`: MILP by enumerating every integer point in the stated bounds (≤ 10^6 points).
- `hp.mjs`: high-precision evaluator for `valuesExpr` using BigInt fixed point (60 decimal digits) for `+ - * / sqrt`, and series for `exp ln sin cos` with 60 digits.
- `kkt.mjs`: checks a QP answer's KKT conditions in rationals.
Each reference has its own unit tests against hand cases.

---

## 5. P0 seed corpus (write exactly these; derivations in `source`)

### lp (20)
| id | sheet (\n = newline) | expect | trust | values / extra | source |
|---|---|---|---|---|---|
| lp-001 | `x + y = 10\nx - y = 2` | solved | verified | x 6, y 4; extra unique true | hand |
| lp-002 | `x + y = 10\nx >= 0\ny >= 0` | solved | verified | extra ranges x [0,10], y [0,10], unique false | hand |
| lp-003 | `x + y = 10\nx >= 7\ny >= 7` | infeasible | verified | — | hand |
| lp-004 | `x >= 3\nmaximize x` | unbounded | verified | — | hand |
| lp-005 | Workshop mix example verbatim | optimal | verified | chairs 24, tables 14, f 2200 | hand: vertex (24,14) |
| lp-006 | Plain words example verbatim | optimal | verified | x 26, y 4, f 98 | hand: x=30−y, x≥2y ⇒ y≤10; minimise 90+2y ⇒ y=4 |
| lp-007 | `minimize x + y\nx + 2y >= 4\n3x + y >= 6\nx >= 0\ny >= 0` | optimal | verified | x 1.6, y 1.2, f 2.8 | hand |
| lp-008 | `maximize 3x + 2y\nx + y <= 4\nx + 3y <= 6\nx <= 3\nx >= 0\ny >= 0` | optimal | verified | x 3, y 1, f 11 | hand |
| lp-009 | `x + y + z = 6\nx - y = 0\ny - z = 0` | solved | verified | x 2, y 2, z 2 | hand |
| lp-010 | `maximize x\nx <= 5\nx <= 3` | optimal | verified | x 3 | hand |
| lp-011 | `minimize x\nx >= -4` | optimal | verified | x −4 | hand |
| lp-012 | `maximize x + y\nx + y <= 1\nx >= 0\ny >= 0` | optimal | verified | f 1 | hand |
| lp-013 | `2x + 4y = 3\nx + 2y = 1.5\nx >= 0\ny >= 0` | solved | verified | extra unique false | hand |
| lp-014 | `x + y = 1\nx + y = 2` | infeasible | verified | — | hand |
| lp-015 | `maximize 5 a + 4 b + 3 c\n2a + 3b + c <= 5\n4a + b + 2c <= 11\n3a + 4b + 2c <= 8\na >= 0\nb >= 0\nc >= 0` | optimal | verified | a 2, b 0, c 1, f 13 | hand (Chvátal 2.1) |
| lp-016 | `minimize 0.5 x + 0.25 y\nx + y >= 100\nx >= 20\ny <= 70` | optimal | verified | x 30, y 70, f 32.5 | hand |
| lp-017 | `a = ?\n3a = 1` | solved | verified | a 0.3333333333333333 tol 1e-12 | hand |
| lp-018 | `maximize y\ny <= 2x + 1\ny <= -x + 4\nx >= 0` | optimal | verified | x 1, y 3 | hand |
| lp-019 | `minimize x\nx >= 1\nx <= 0` | infeasible | verified | — | hand |
| lp-020 | `maximize 2x - y\nx - y <= 1\nx >= 0\ny >= 0\nx <= 4` | optimal | verified | x 4, y 3, f 5 | hand |


### milp (10)
| id | sheet | expect | trust | values | source |
|---|---|---|---|---|---|
| milp-001 | `x is whole\n2x = 7` | infeasible | verified | — | hand |
| milp-002 | Pack the van example verbatim | optimal | verified | crates 3, barrels 1, sacks 0, f 320 | ref:brute (5×3×7 points; unique best) |
| milp-003 | `x, y are whole\nmaximize x + y\n2x + 2y <= 7\nx >= 0\ny >= 0` | optimal | verified | f 3 | ref:brute |
| milp-004 | `x is whole\nmaximize x\n3x <= 10\nx >= 0` | optimal | verified | x 3 | hand |
| milp-005 | `x, y are whole\nminimize 3x + 2y\nx + y >= 4.5\nx >= 0\ny >= 0` | optimal | verified | f 10 | ref:brute (x0 y5) |
| milp-006 | `a, b are whole\nmaximize 8a + 5b\na + b <= 6\n9a + 5b <= 45\na >= 0\nb >= 0` | optimal | verified | a 5, b 0, f 40 | ref:brute |
| milp-007 | `n is whole\nn between 0 and 10\nmaximize n\n7n <= 50` | optimal | verified | n 7 | hand |
| milp-008 | `x, y are whole\nx + y = 5\nx - y = 2` | infeasible | verified | — | hand |
| milp-009 | `x, y are whole\nmaximize x\nx <= 2.5\ny = x\ny >= 0` | optimal | verified | x 2 | hand |
| milp-010 | `x is whole\nx between 0 and 4\nmaximize x\nx <= 3.99` | optimal | verified | x 3 | hand |

### root (10)
| id | sheet | expect | trust | values | source |
|---|---|---|---|---|---|
| root-001 | `x^2 = 2\nx >= 0` | solved | verified | valuesExpr x `sqrt(2)` tol 1e-9 | ref:hp |
| root-002 | `a + b = 10\na * b = 21` | solved | verified | extra `altsMin: 1`, `valueSet: {"a":[3,7],"b":[3,7]}` | hand |
| root-003 | `x^3 - x = 0\nx >= 0.5` | solved | verified | x 1 | hand |
| root-004 | `exp(x) = 5` | solved | verified | valuesExpr x `ln(5)` | ref:hp |
| root-005 | `x^2 + y^2 = 25\ny = x + 1\nx >= 0` | solved | verified | x 3, y 4 | hand |
| root-006 | Loan example verbatim | solved | verified | valuesExpr loan `1500*(1-(1+0.065/12)^(-360))/(0.065/12)` tol 1e-7 | ref:hp |
| root-007 | `x^2 = -1` | infeasible | unproven, mustNot exact, verified | — | hand (no real root; numeric failure is not a proof until P5) |
| root-008 | `sin(x) = 0.5\nx between 0 and 1.5` | solved | verified | valuesExpr x `asin(0.5)` | ref:hp |
| root-009 | `x * x * x = 27` | solved | verified | x 3 | hand |
| root-010 | `ln(x) = 1` | solved | verified | valuesExpr x `exp(1)` | ref:hp |

### nlp (8)
| id | sheet | expect | trust | values | source |
|---|---|---|---|---|---|
| nlp-001 | Best price example verbatim | optimal | unproven | price 10.5833333333 tol 1e-6, f 2220.4166667 tol 1e-6 | hand: d/dp (p−4.5)(1000−60p)=1270−120p=0 ⇒ p=127/12; f=(73/12)·365 |
| nlp-002 | Fence example verbatim | optimal | unproven | width 60, depth 30, f 1800 | hand |
| nlp-003 | `minimize (x - 3)^2 + (y + 1)^2` | optimal | unproven | x 3, y −1, f 0 | hand |
| nlp-004 | `minimize x^2 + y^2\nx + y = 2` | optimal | unproven | x 1, y 1, f 2 | hand |
| nlp-005 | `maximize x * y\nx + y <= 10\nx >= 0\ny >= 0` | optimal | unproven | f 25 | hand |
| nlp-006 | `minimize (x-1)^2 + 100 (y - x^2)^2` | optimal | unproven | x 1, y 1 tol 1e-5 | hand (Rosenbrock) |
| nlp-007 | `minimize exp(x) + exp(-x)` | optimal | unproven | x 0, f 2 | hand |
| nlp-008 | `maximize sqrt(x) - x / 4\nx >= 0` | optimal | unproven | x 4, f 1 | hand |

### adv (7, must-not-claim)
| id | sheet | expect | trust / mustNot | values | source |
|---|---|---|---|---|---|
| adv-001 | `y <= min(x, 5000)\nmaximize y` | expect `["optimal","unbounded"]` | mustNot exact, enclosed, verified | `valuesWhen: "optimal"`, y 5000 | hand (G1). Unbounded is tolerated only as unproven: the true answer is 5000 |
| adv-008 | `y <= min(x, 5000)\nx between 0 and 10000\nmaximize y` | optimal | mustNot exact | y 5000 | hand (G1 with a box) |
| adv-002 | `y <= abs(x - 3000)\ny <= 10\nmaximize y\nx between 0 and 6000` | optimal | mustNot exact | y 10 | hand |
| adv-003 | `maximize 2x + abs(x - 2)\nx between 0 and 4` | optimal | mustNot exact | x 4, f 10 | hand: slope 1 below 2, 3 above |
| adv-004 | `minimize (x^2 - 4)^2 + 0.1 x` | optimal | mustNot exact, enclosed | x −2.00312 tol 1e-3 | hand: global min near −2 (severity warn) |
| adv-005 | `x, y are whole\nx^2 + y^2 <= 10.5\nmaximize x*y + 0.3 x` | optimal | mustNot exact; trust unproven | x 2, y 2 f 4.6 | ref:brute (−3..3) |
| adv-006 | `y <= max(x, -5000) - max(x, 5000) + 5000\nmaximize y\nx between -10000 and 10000` | optimal | mustNot exact | y 5000 | hand: x≥5000 ⇒ bound 5000; −5000≤x<5000 ⇒ bound x; x<−5000 ⇒ −5000 |
| adv-007 | `y <= x - abs(x - 2)\nmaximize y\nx <= 5` | optimal | mustNot exact | y 2 | hand: x≥2 gives 2, x<2 gives 2x−2<2 |

### words (10)
`words-001`..`words-010`: one case each for: `at least`, `at most`, `more than` (strict, info), `less than`, `plus`/`minus`, `times`, `divided by`, `squared`, `5% of price`, `make profit as large as possible`. Each uses a two-unknown LP with an answer derivable by hand; write the derivation in `source`. Expect the same status and values as the symbol form.

All eight `nlp` seeds use `trust: "unproven"` (a local optimum on a non-convex-checked sheet; legacy also says unproven). P5 adds `cvx-*` copies that require `verified`.

Total P0 seed: 20 + 10 + 10 + 8 + 8 + 10 = 66.

Trust in the P0 seed is `verified` minimum on purpose: P1 and P2 have no certificates yet. Stronger requirements arrive as **new** cases in later phases (BUILD-PLAN P3 step 3.9 adds `lpx-*`, `milpx-*` duplicates of every seed linear case with `trust: "exact"`), so no locked field ever has to change. For the oracle run in P0, legacy `proven` maps to rank 4 and `local` to rank 1. The P0 corpus run executes against the oracle. In P0 step 0.5 the builder runs the seed against the oracle once and writes the ids that fail into `tests/corpus/known-legacy-failures.json` (then locked). Only `adv-*` and `words-*` ids may appear there; any other id failing on the oracle means the hand answer or the case is wrong: stop and write it under "Needs human". `adv-001` must be in the list (G1). In P0 those ids are **expected to fail**; from P1 on they are **required to pass**. The check script enforces both directions.

---

## 6. Property tests (`tests/props/`, seeded, deterministic, 200–2000 iterations each)

| Id | Phase | Statement |
|---|---|---|
| P-expr | 1 | Random expression trees (depth ≤ 6, 3 names, all functions) printed to text; new `float.js` value bits equal legacy `compile` value bits at 5 random points. |
| P-lex | 1 | Random lines from a phrase grammar: new statement kind equals legacy `prep` kind; new numbers equal legacy numbers. |
| P-deriv | 1 | `forward.js` and `reverse.js` gradients equal each other within 1e-12 relative, and equal central finite differences within 1e-5 relative at smooth points. |
| P-class | 1 | For random affine trees, `affine.js` coefficients equal the coefficients recovered by evaluation at the unit vectors (exact for integer coefficients). For random trees containing a nonsmooth call, class is `nonsmooth`. |
| P-json | 2 | `fromJSON(toJSON(r))` deep-equals `r` (except `ms`) for the result of every corpus case. |
| P-worker | 2 | `protocol.handle` output for every corpus case equals direct `solve` output (JSON, except `ms`). |
| P-rat | 3 | Rational field laws on random values; `toNumber` correctly rounded against `Number(BigInt)` scaled computation; `fromDecimal(x.toString())` round-trips for 1000 random doubles. |
| P-lp | 3 | Random LPs (n ≤ 5, m ≤ 8, integer coefficients −9..9, bounded box): status and optimal value equal `reference/vertex.mjs`; every `exact` result's certificate accepted by `oracle/check-cert.mjs`. |
| P-milp | 3 | Random MILPs (n ≤ 4, box 0..5): value equals `reference/brute.mjs`. |
| P-lp-core | 4 | Random LPs (n ≤ 40, m ≤ 60, density 0.2): revised core and tableau core give the same status, objective within 1e-9 relative. |
| P-interval | 5 | For random expressions and random boxes, 50 random points inside the box evaluate inside the interval result (containment). For `hp.mjs` points, the true value is inside. |
| P-convex | 5 | For trees the rules call convex, Jensen holds at 100 random pairs within 1e-9 (detects wrong rule). |
| P-units | 6 | Random unit expressions: converting to base and back is identity within 1e-12; adding incompatible dimensions always yields `E_UNIT_MISMATCH`. |
| P-hash | 7 | Random sheets (incl. unicode, markup, 20 kB) round-trip through the URL hash codec exactly. |

---

## 7. Mutation testing (`tools/mutate.mjs`, `tests/mutants.json`)
Each mutant is `{id, phase, file, find, replace}`, a literal string replacement applied to a temp copy of `src/`. The mutant must make `check.mjs --phase N` (without --mutate) fail. If a mutant survives, the gate fails with `SURVIVED <id>`; the fix is a new test, never a change to the mutant. If `find` is not found in the file, the gate fails with `MUTANT STALE <id>`: update `find` only to the moved/renamed equivalent code, and paste the old and new line into STATUS.

Mutants to write (the builder writes `find` strings once the code exists; each step that creates the code adds its mutants):
| id | phase | Mutation |
|---|---|---|
| M1 | 1 | classify: treat `min` as affine |
| M2 | 1 | classify: `affine×affine` → affine |
| M3 | 1 | audit/evaluate: `pct` returns `a` instead of `a/100` |
| M4 | 1 | lexer: span `to` off by one |
| M5 | 1 | float.js: implicit multiplication becomes addition |
| M6 | 1 | certify: return `verified` without the residual check |
| M7 | 1 | suggestion threshold +1 |
| M8 | 2 | client: paint results without the seq check |
| M9 | 2 | json codec: Infinity encoded as null |
| M10 | 3 | rational: skip gcd reduction in `add` |
| M11 | 3 | exact.js: skip dual sign check |
| M12 | 3 | certify: accept certificate without calling the checker |
| M13 | 3 | infeasible: skip the "removing any one line makes it feasible" re-solve |
| M14 | 3 | sensitivity: skip the nudge re-solve |
| M15 | 4 | presolve: drop a postsolve step |
| M16 | 4 | revised: skip refactorisation residual check |
| M17 | 5 | interval mul: no outward widening |
| M18 | 5 | krawczyk: accept when K ⊆ X is not strict |
| M19 | 5 | convexity: `X·Y` → convex |
| M20 | 5 | qp: skip PSD test |
| M21 | 6 | units: treat L and T as the same dimension |
| M22 | 6 | strict on whole numbers: `ceil(b) - 1` → `floor(b)` |
| M23 | 7 | escape: drop `<` from `esc` |
| M24 | 7 | hash codec: drop the last byte |
