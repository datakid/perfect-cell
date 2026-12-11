import { test, eq, ok, throws } from '../lib/t.mjs';
import { point, iv, ivSub, ivAdd, ivMul, ivPowInt, nextUp } from '../../src/engine/num/interval.js';
import { boundMinimum, splitBox } from '../../src/engine/solvers/ibb.js';

const budget = n => {
  let left = n;
  return () => (left-- > 0);
};

const parabola = {
  lowerBound: box => ({ lower: ivPowInt(ivSub(box[0], point(1)), 2).lo }),
  candidate: box => {
    const m = box[0].lo / 2 + box[0].hi / 2;
    return { upper: ivPowInt(ivSub(point(m), point(1)), 2).hi, x: [m] };
  }
};

const quartic = {
  value: x => x * x * x * x - 2 * x * x + 0.1 * x,
  enclose: X => ivAdd(ivSub(ivPowInt(X, 4), ivMul(point(2), ivPowInt(X, 2))), ivMul(point(0.1), X))
};
quartic.lowerBound = box => ({ lower: quartic.enclose(box[0]).lo });
quartic.candidate = box => {
  const m = box[0].lo / 2 + box[0].hi / 2;
  return { upper: quartic.enclose(point(m)).hi, x: [m] };
};

const rosenbrock = {
  enclose: (X, Y) => ivAdd(ivPowInt(ivSub(X, point(1)), 2), ivMul(point(100), ivPowInt(ivSub(Y, ivPowInt(X, 2)), 2))),
  lowerBound: box => ({ lower: rosenbrock.enclose(box[0], box[1]).lo }),
  candidate: box => {
    const x = box[0].lo / 2 + box[0].hi / 2, y = box[1].lo / 2 + box[1].hi / 2;
    return { upper: rosenbrock.enclose(point(x), point(y)).hi, x: [x, y] };
  }
};

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const refine = (f, x, h, lo, hi) => {
  let a = Math.max(lo, x - h), b = Math.min(hi, x + h);
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 80; i++) {
    const c = b - g * (b - a), d = a + g * (b - a);
    if (f(c) < f(d)) b = d; else a = c;
  }
  return f((a + b) / 2);
};

const gridMinimum = (f, lo, hi, steps) => {
  let best = Infinity, at = lo;
  for (let i = 0; i <= steps; i++) {
    const x = lo + (hi - lo) * i / steps, v = f(x);
    if (v < best) { best = v; at = x; }
  }
  const h = (hi - lo) / steps;
  return { at, value: Math.min(best, refine(f, at, h, lo, hi)) };
};

test('splitBox halves the widest side and the halves cover the box', () => {
  const box = [iv(0, 1), iv(-4, 6), iv(2, 3)];
  const [a, b] = splitBox(box);
  eq(a, [iv(0, 1), iv(-4, 1), iv(2, 3)]);
  eq(b, [iv(0, 1), iv(1, 6), iv(2, 3)]);
  ok(a[0] === box[0] && b[2] === box[2]);
});

test('splitBox keeps the doubt flag and refuses boxes that cannot be split', () => {
  eq(splitBox([iv(0, 2, true)])[0][0].d, true);
  eq(splitBox([iv(1, 1)]), null);
  eq(splitBox([iv(1, nextUp(1))]), null);
  eq(splitBox([iv(1, 1), iv(3, 3)]), null);
  eq(splitBox([iv(1, 1), iv(0, 4)])[0][0], iv(1, 1));
});

test('a convex parabola is minimised with a tight bound', () => {
  const r = boundMinimum([iv(-3, 3)], { ...parabola, spend: budget(100000), tolerance: 1e-9 });
  ok(r.best && r.best.upper >= 0 && r.best.upper < 1e-8);
  ok(r.bound <= 0 && r.bound > -1e-8);
  ok(r.gap <= 1e-8);
  ok(Math.abs(r.best.x[0] - 1) < 1e-3);
  eq(r.unresolved, []);
});

test('the non convex quartic keeps a rigorous bound around the true minimum', () => {
  const { at, value: truth } = gridMinimum(quartic.value, -2, 2, 400000);
  const r = boundMinimum([iv(-2, 2)], { ...quartic, spend: budget(200000), tolerance: 1e-7 });
  ok(r.bound <= truth + 1e-14, 'bound ' + r.bound + ' above the true minimum ' + truth);
  ok(r.best.upper >= truth - 1e-14, 'incumbent below the true minimum');
  ok(r.gap <= 1e-6, 'gap ' + r.gap);
  ok(Math.abs(r.best.x[0] - at) < 1e-2);
  ok(at < 0);
});

test('the two dimensional valley is solved to its tolerance', () => {
  const r = boundMinimum([iv(-2, 2), iv(-1, 3)], { ...rosenbrock, spend: budget(400000), tolerance: 1e-3 });
  ok(r.bound <= 0 && r.best.upper >= 0);
  ok(r.gap <= 1e-3, 'gap ' + r.gap);
  ok(Math.abs(r.best.x[0] - 1) < 0.1 && Math.abs(r.best.x[1] - 1) < 0.2);
});

test('running out of budget keeps every open box and a valid bound', () => {
  const r = boundMinimum([iv(-2, 2)], { ...quartic, spend: budget(25), tolerance: 1e-12 });
  ok(r.unresolved.length > 0);
  const truth = gridMinimum(quartic.value, -2, 2, 100000).value;
  ok(r.bound <= truth);
  ok(r.gap > 1e-12);
  for (const u of r.unresolved) ok(u.box[0].lo >= -2 && u.box[0].hi <= 2);
});

test('no budget at all leaves the whole domain unresolved', () => {
  const r = boundMinimum([iv(-1, 1)], { ...parabola, spend: () => false });
  eq(r.best, null);
  eq(r.unresolved.length, 1);
  eq(r.bound, -Infinity);
  eq(r.gap, Infinity);
});

test('excluded boxes are dropped and never counted', () => {
  const lowerBound = box => (box[0].lo > 2 ? { excluded: true } : parabola.lowerBound(box));
  const r = boundMinimum([iv(-3, 3)], { lowerBound, candidate: parabola.candidate, spend: budget(100000), tolerance: 1e-6 });
  ok(r.gap <= 1e-6 && r.bound <= 0);
  eq(r.unresolved, []);
});

test('a domain that is excluded everywhere has no minimum and no bound', () => {
  const r = boundMinimum([iv(0, 1)], { lowerBound: () => ({ excluded: true }), candidate: () => null, spend: budget(100) });
  eq([r.best, r.bound, r.gap, r.unresolved], [null, Infinity, Infinity, []]);
});

test('candidates that are not finite or not better are ignored', () => {
  let n = 0;
  const candidate = () => ({ upper: [Infinity, NaN, -Infinity, 5, 7, 3, 4][n++ % 7], x: [0] });
  const r = boundMinimum([iv(0, 1)], { lowerBound: () => ({ lower: 0 }), candidate, spend: budget(7), tolerance: 0 });
  eq(r.best.upper, 3);
});

test('a missing or malformed bound report falls back to the parent bound', () => {
  let calls = 0;
  const lowerBound = () => [undefined, { lower: NaN }, { lower: 'x' }, null][calls++ % 4];
  const r = boundMinimum([iv(0, 1)], { lowerBound, candidate: () => ({ upper: 1, x: [0] }), spend: budget(20), tolerance: 0 });
  eq(r.bound, -Infinity);
});

test('a bound never rises above the incumbent', () => {
  const r = boundMinimum([iv(0, 1)], { lowerBound: () => ({ lower: 10 }), candidate: () => ({ upper: 2, x: [0] }), spend: budget(10), tolerance: 0 });
  eq(r.bound, 2);
  eq(r.gap, nextUp(0));
});

test('children never forget the bound their parent proved', () => {
  let calls = 0;
  const lowerBound = () => ({ lower: calls++ === 0 ? 5 : 0 });
  const r = boundMinimum([iv(0, 1)], { lowerBound, candidate: () => ({ upper: 10, x: [0] }), spend: budget(3), tolerance: 0 });
  eq(r.bound, 5);
  ok(r.unresolved.every(u => u.lower === 5));
});

test('boxes with equal bounds are taken in the order they were made', () => {
  const seen = [];
  const lowerBound = box => {
    seen.push([box[0].lo, box[0].hi]);
    return { lower: -Infinity };
  };
  boundMinimum([iv(0, 8)], { lowerBound, candidate: () => null, spend: budget(4), tolerance: 0 });
  eq(seen, [[0, 8], [0, 4], [4, 8], [0, 2]]);
});

test('a box too narrow to split stays unresolved with its bound', () => {
  const r = boundMinimum([iv(1, nextUp(1))], { lowerBound: () => ({ lower: 0 }), candidate: () => ({ upper: 5, x: [1] }), spend: budget(10), tolerance: 0 });
  eq(r.unresolved.length, 1);
  eq(r.unresolved[0].lower, 0);
  eq(r.bound, 0);
  eq(r.best.upper, 5);
});

test('invalid domains and tolerances throw', () => {
  const opts = { ...parabola, spend: budget(10) };
  throws(() => boundMinimum([], opts), /Invalid search domain/);
  throws(() => boundMinimum([iv(0, Infinity)], opts), /Invalid search domain/);
  throws(() => boundMinimum([{ lo: NaN, hi: 1, d: false }], opts), /Invalid search domain/);
  throws(() => boundMinimum([{ lo: 2, hi: 1, d: false }], opts), /Invalid search domain/);
  throws(() => boundMinimum([iv(0, 1)], { ...opts, tolerance: -1 }), /Invalid search domain/);
  throws(() => boundMinimum([iv(0, 1)], { ...opts, tolerance: NaN }), /Invalid search domain/);
  throws(() => boundMinimum([iv(0, 1)], { ...opts, tolerance: Infinity }), /Invalid search domain/);
});

test('random cubics and quartics: the bound is below and the incumbent above the true minimum', () => {
  const rand = rng(8);
  for (let t = 0; t < 40; t++) {
    const c = [0, 1, 2, 3, 4].map(() => rand() * 6 - 3);
    const poly = x => c[0] + x * (c[1] + x * (c[2] + x * (c[3] + x * c[4])));
    const enclose = X => {
      let r = point(c[4]);
      for (const k of [c[3], c[2], c[1], c[0]]) r = ivAdd(ivMul(r, X), point(k));
      return r;
    };
    const lo = -1 - rand() * 2, hi = 1 + rand() * 2;
    const truth = gridMinimum(poly, lo, hi, 20000).value;
    const r = boundMinimum([iv(lo, hi)], {
      lowerBound: box => ({ lower: enclose(box[0]).lo }),
      candidate: box => ({ upper: enclose(point(box[0].lo / 2 + box[0].hi / 2)).hi, x: [box[0].lo / 2 + box[0].hi / 2] }),
      spend: budget(60000),
      tolerance: 1e-6
    });
    ok(r.bound <= truth + 1e-14, 'case ' + t + ' bound ' + r.bound + ' truth ' + truth);
    ok(r.best.upper >= truth - 1e-14, 'case ' + t + ' incumbent ' + r.best.upper + ' truth ' + truth);
  }
});

test('the box with the smallest bound is taken next', () => {
  const seen = [];
  const lowerBound = box => {
    seen.push([box[0].lo, box[0].hi]);
    return { lower: box[0].lo };
  };
  boundMinimum([iv(0, 8)], { lowerBound, candidate: () => null, spend: budget(7), tolerance: 0 });
  eq(seen, [[0, 8], [0, 4], [4, 8], [0, 2], [2, 4], [0, 1], [1, 2]]);
  const heavy = [];
  const prefer = box => {
    heavy.push([box[0].lo, box[0].hi]);
    return { lower: box[0].lo >= 4 || box[0].hi - box[0].lo === 8 ? 0 : 5 };
  };
  boundMinimum([iv(0, 8)], { lowerBound: prefer, candidate: () => null, spend: budget(5), tolerance: 0 });
  eq(heavy, [[0, 8], [0, 4], [4, 8], [4, 6], [6, 8]]);
});

test('regions whose bound exceeds the incumbent are never split', () => {
  let evaluations = 0;
  const lowerBound = box => {
    evaluations++;
    return { lower: box[0].lo * box[0].lo };
  };
  const candidate = box => {
    const m = (box[0].lo + box[0].hi) / 2;
    return { upper: m * m, x: [m] };
  };
  const r = boundMinimum([iv(0, 1024)], { lowerBound, candidate, spend: budget(100000), tolerance: 1e-3 });
  ok(evaluations < 200, evaluations + ' evaluations');
  ok(r.bound <= 0 && r.best.upper < 1e-3 + 1e-9);
  ok(r.gap <= 1e-3);
});

test('boxes whose bound is unknown are only split to a limited depth', () => {
  let evaluations = 0;
  const lowerBound = () => {
    evaluations++;
    return { lower: -Infinity };
  };
  const r = boundMinimum([iv(0, 8)], { lowerBound, candidate: () => null, spend: budget(100000), maxDoubtDepth: 3 });
  eq(evaluations, 15);
  eq(r.unresolved.length, 8);
  eq(r.bound, -Infinity);
  ok(r.unresolved.every(u => u.box[0].hi - u.box[0].lo === 1));
  const deep = boundMinimum([iv(0, 8)], { lowerBound, candidate: () => null, spend: budget(100000), maxDoubtDepth: 0 });
  eq(deep.unresolved.length, 1);
  let calls = 0;
  const known = () => {
    calls++;
    return { lower: 0 };
  };
  const finite = boundMinimum([iv(0, 8)], { lowerBound: known, candidate: () => ({ upper: 1, x: [0] }), spend: budget(100000), tolerance: 2, maxDoubtDepth: 0 });
  eq([calls, finite.unresolved.length], [1, 0]);
});

test('the default depth limit for unknown bounds is fourteen', () => {
  let evaluations = 0;
  const r = boundMinimum([iv(0, 16384)], { lowerBound: () => { evaluations++; return { lower: -Infinity }; }, candidate: () => null, spend: budget(1000000) });
  eq(evaluations, 32767);
  eq(r.unresolved.length, 16384);
});
