import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { solveSheet, standardize, sheet, exact, twoPhase } from '../draft/index.mjs';
import { solveStandard as dense } from '../draft/dense-reference.mjs';

import { runCorpus } from './corpus.mjs';

test('300 generated sheet checks', () => {
  assert.deepEqual(runCorpus(),{total:300,failures:[]});
});

test('finite choices, aggregates and closed form ranges', () => {
  const r = solveSheet('x in {1,2,5}\nx <= 4\nmaximize sum(x,1..12) + avg([2,4])');
  assert.equal(r.goal,'83');
  assert.deepEqual(r.names,[{name:'x',value:'2'}]);
});

test('line groups remain intact during conflict extraction', () => {
  const r = solveSheet('0 <= x <= 5\nx >= 7\ny >= 1');
  assert.deepEqual(r.conflict,{lines:[0,1],irreducible:true});
});

test('global optimization encloses the analytic minimum', () => {
  const r = solveSheet('x between -2 and 2\nminimize (x^2-1)^2');
  assert.equal(r.kind,'global-bound');
  assert.ok(r.bound <= 0 && r.goal >= 0 && r.gap <= 1e-8);
});

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const source = html.split('<script>\n')[1].split('const EX = [')[0];
const legacy = runInNewContext(source + '\n({build, solve, linear})', { performance });

test('offline solver uses symbolic structure and checks rounded points', () => {
  assert.equal(legacy.linear(legacy.build('x = ?\nmaximize 1e-25*x^2 + x')), null);
  const m = legacy.build('x + y = 10\nx - y = 2');
  assert.deepEqual([...legacy.solve(m).x].map(Math.round), [6,4]);
  const r = legacy.solve(legacy.build('x is whole\n10000000*x = 3'));
  assert.notEqual(r.trust, 'proven');
  assert.notEqual(r.status, 'solved');
});

for (const [text,kind,goal] of [
  ['3x = 1\nmaximize x','optimal','1/3'],
  ['x >= 3\nx <= 2','infeasible'],
  ['x >= 0\nmaximize x','unbounded'],
  ['x < 3\nmaximize x','supremum','3'],
  ['x > -2\nminimize x','infimum','-2'],
  ['x > 2\nx <= 2','infeasible'],
  ['0 < x <= 1\nmaximize x','optimal','1'],
  ['x is whole\n0.5x < -1\nmaximize x','integer-candidate','-3'],
  ['x is whole\n2x <= 7\nmaximize x','integer-candidate','3'],
  ['x is whole\n2x = 7','no-integer-candidate'],
  ['x <= 2\nmaximize 4x + 1','optimal','9']
]) test(text, () => {
  const r = solveSheet(text);
  assert.equal(r.kind,kind);
  if (goal !== undefined) assert.equal(r.goal,goal);
  if (r.names) assert.equal(r.audit.ok,true);
  if (['supremum','infimum'].includes(kind)) assert.equal(r.names,undefined);
  assert.doesNotThrow(() => JSON.stringify(r));
});

test('partial MILP retains the exact objective bound with sign and offset', () => {
  const r = solveSheet('x is whole\n2x >= 3\nminimize x + 5',{nodeLimit:1});
  assert.equal(r.kind,'inconclusive');
  assert.equal(r.bound,'13/2');
});

test('limits cannot manufacture a verdict', () => {
  assert.equal(solveSheet('x <= 3\nmaximize x',{workLimit:1}).kind,'inconclusive');
  assert.equal(solveSheet('x <= 300\nmaximize x',{maxBits:4}).kind,'inconclusive');
});

test('line ownership and exact prices', () => {
  const r = solveSheet('0 <= x <= 5\nmaximize 2x');
  assert.deepEqual(r.rows.map(v => [v.line,v.price]),[[0,'0'],[0,'2']]);
});

test('sparse and dense agreement with independent witness replay', () => {
  let seed = 853;
  const pick = n => (seed = seed * 16807 % 2147483647) % n;
  for (let k = 0; k < 250; k++) {
    const vector = n => Array.from({length:n}, () => exact.q(BigInt(pick(7)-3)));
    const b = vector(pick(6)), c = vector(pick(7)), A = b.map(() => vector(c.length));
    const r = twoPhase.solveStandard(A,b,c);
    assert.equal(r.kind,dense(A,b,c).kind,`case ${k}`);
    assert.ok(exact.checkStandardLP(A,b,c,r),`case ${k}`);
  }
});

test('known cycling LP terminates with Bland ordering', () => {
  const model = sheet.parseSheet('x >= 0\ny >= 0\nz >= 0\nw >= 0\nx - 11y - 5z + 18w <= 0\nx - 3y - z + 2w <= 0\nx <= 1\nmaximize 10x - 57y - 9z - 24w');
  const {A,b,c} = standardize(model);
  const r = twoPhase.solveStandard(A,b,c);
  assert.equal(r.kind,'optimal');
  assert.equal(exact.exactText(exact.qdot(c,r.x)),'1');
});
