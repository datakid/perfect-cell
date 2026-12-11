import { test, eq, ok, throws } from '../lib/t.mjs';
import { createHistory } from '../../src/ui/history.js';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('starts with nothing to undo or redo', () => {
  const h = createHistory('a');
  eq([h.value, h.canUndo, h.canRedo], ['a', false, false]);
  eq(h.undo(), 'a');
  eq(h.redo(), 'a');
});

test('push, undo and redo walk the line', () => {
  const h = createHistory('a');
  h.push('b');
  h.push('c');
  eq([h.value, h.canUndo, h.canRedo], ['c', true, false]);
  eq(h.undo(), 'b');
  eq(h.undo(), 'a');
  eq([h.canUndo, h.canRedo], [false, true]);
  eq(h.redo(), 'b');
  eq(h.redo(), 'c');
  eq(h.canRedo, false);
});

test('a new push clears redo', () => {
  const h = createHistory('a');
  h.push('b');
  h.undo();
  h.push('x');
  eq([h.value, h.canRedo], ['x', false]);
  eq(h.undo(), 'a');
});

test('pushing the current value changes nothing', () => {
  const h = createHistory('a');
  h.push('b');
  h.undo();
  h.push('a');
  eq([h.canUndo, h.canRedo], [false, true]);
  h.redo();
  h.push('b');
  eq([h.value, h.canUndo], ['b', true]);
});

test('the limit drops the oldest entries only', () => {
  const h = createHistory(0, { limit: 3 });
  for (let i = 1; i <= 6; i++) h.push(i);
  const seen = [];
  while (h.canUndo) seen.push(h.undo());
  eq(seen, [5, 4, 3]);
  eq(h.value, 3);
});

test('limit one keeps a single step', () => {
  const h = createHistory('a', { limit: 1 });
  h.push('b');
  h.push('c');
  eq(h.undo(), 'b');
  eq(h.canUndo, false);
});

test('invalid limits throw', () => {
  for (const limit of [0, -1, 1.5, NaN, Infinity, '3']) throws(() => createHistory('a', { limit }), /Invalid history limit/);
});

test('histories do not share state', () => {
  const a = createHistory('a'), b = createHistory('a');
  a.push('x');
  eq([a.value, b.value, b.canUndo], ['x', 'a', false]);
});

test('random operations agree with a plain model', () => {
  const rand = rng(404);
  for (let round = 0; round < 60; round++) {
    const limit = 1 + Math.floor(rand() * 6);
    const h = createHistory('s0', { limit });
    let line = ['s0'], at = 0;
    for (let step = 0; step < 120; step++) {
      const r = rand();
      if (r < 0.5) {
        const next = 's' + Math.floor(rand() * 5);
        h.push(next);
        if (next !== line[at]) {
          line = line.slice(0, at + 1);
          line.push(next);
          at++;
          if (line.length > limit + 1) {
            line.shift();
            at--;
          }
        }
      } else if (r < 0.75) {
        h.undo();
        if (at > 0) at--;
      } else {
        h.redo();
        if (at < line.length - 1) at++;
      }
      eq(h.value, line[at]);
      eq(h.canUndo, at > 0);
      eq(h.canRedo, at < line.length - 1);
    }
  }
  ok(true);
});
