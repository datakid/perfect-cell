import test from 'node:test';
import assert from 'node:assert/strict';
import { solveSheet } from '../draft/solve-sheet.mjs';

test('checked repair preserves comments and solves the entire sheet', () => {
  const source = ['x >= 8 # floor','x <= 5','maximize x'];
  const result = solveSheet(source.join('\n'));
  assert.deepEqual(result.fix,{line:0,before:source[0],after:'x >= 5 # floor'});
  source[result.fix.line] = result.fix.after;
  assert.equal(solveSheet(source.join('\n')).goal,'5');
});

test('two independent contradictions cannot be repaired by one edit', () => {
  const result = solveSheet('x >= 8\nx <= 5\ny >= 3\ny <= 1');
  assert.equal(result.kind,'infeasible');
  assert.equal(result.fix,undefined);
});

test('sheet budget cannot raise caller ceiling', () => {
  assert.equal(solveSheet('budget 5000\nx <= 5\nmaximize x',{workLimit:1}).budget,1);
  assert.equal(solveSheet('budget 1\nx <= 5\nmaximize x').kind,'inconclusive');
  assert.equal(solveSheet('budget 0\nx <= 5').kind,'parse-error');
  assert.equal(solveSheet('budget 7\nbudget 3').kind,'parse-error');
});

test('minimization price in original objective direction', () => {
  const result = solveSheet('x >= 3\nminimize 4x');
  assert.equal(result.rows[0].price,'4');
});
