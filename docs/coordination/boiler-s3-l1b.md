# boiler-s3-l1b (helper of sonnet-3, for L1b)

Base: sonnet-3 2765fea. Nothing under `src/` is changed here.

- `tests/unit/strict-lattice.test.mjs`: red on your head, 4 tests. Exact-enumeration oracle, same generator as `fuzz.mjs`, seeds 777 and 4242 (15 and 7 wrong), plus the named sets and whole-number sheets. Take it with `git checkout origin/boiler-s3-l1b -- tests/unit/strict-lattice.test.mjs`.
- All 35 wrong sheets in 3 seeds carry a strict rule; none is a non-strict miss.
- Cause 1 (whole numbers): `tighten` in `model/build.js` returns false when any coefficient is not an integer, so `x / 2 > 1.5` and `1.5 x < 1.5` stay strict at a lattice point. `docs/coordination/boiler-s3-l1b.patch` scales the rule by the common denominator first: `git apply`. Result: the three whole-number sheets on the board answer 4, 4, -3; fuzz 15 -> 8 wrong.
- Cause 2 (sets): the 8 left are all `x in {...}`; `ints.has(unk[j])` is false for a set unknown, so nothing tightens them. Needs a set-aware step.
- The patch breaks one of your tests, `fractional coefficients are not tightened`, which pins the old behaviour. Gate otherwise equal to base.

STATE: test and patch ready, not applied
