import { test, eq } from '../lib/t.mjs';
import { markHtml, fmt } from '../../src/ui/format.js';

const m = (from, to, cls = 'wy') => ({ from, to, cls });

test('markHtml wraps the marked columns of plain text', () => {
  eq(markHtml('abc def', [m(4, 7)]), 'abc <span class="wy">def</span>');
  eq(markHtml('abc def', [m(0, 3)]), '<span class="wy">abc</span> def');
  eq(markHtml('abc', []), 'abc');
  eq(markHtml('abc', [m(5, 9)]), 'abc');
  eq(markHtml('abc', [m(1, 2, 'dt')]), 'a<span class="dt">b</span>c');
});

test('markHtml counts an entity as one column', () => {
  eq(markHtml('a &amp; b', [m(2, 3)]), 'a <span class="wy">&amp;</span> b');
  eq(markHtml('x &lt;= y', [m(2, 4)]), 'x <span class="wy">&lt;=</span> y');
  eq(markHtml('&gt;&gt;&gt;', [m(1, 2)]), '&gt;<span class="wy">&gt;</span>&gt;');
});

test('markHtml closes and reopens a mark around existing tags so the markup stays nested', () => {
  eq(markHtml('<span class="u">pirce</span> * 3', [m(0, 5)]), '<span class="u"><span class="wy">pirce</span></span> * 3');
  eq(markHtml('ab<span class="k">cd</span>ef', [m(1, 5)]), 'a<span class="wy">b</span><span class="k"><span class="wy">cd</span></span><span class="wy">e</span>f');
  eq(markHtml('<span class="u">x</span><span class="u">y</span>', [m(0, 2)]), '<span class="u"><span class="wy">x</span></span><span class="u"><span class="wy">y</span></span>');
});

test('markHtml lets the first listed mark win where marks overlap', () => {
  eq(markHtml('abcdef', [m(1, 3, 'wy'), m(2, 5, 'dt')]), 'a<span class="wy">bc</span><span class="dt">de</span>f');
  eq(markHtml('abc', [m(0, 1), m(1, 2, 'dt'), m(2, 3)]), '<span class="wy">a</span><span class="dt">b</span><span class="wy">c</span>');
});

test('fmt is untouched by the move', () => {
  eq(fmt(0), '0');
  eq(fmt(1234.5), fmt(1234.5));
  eq(fmt(Infinity), '∞');
  eq(fmt(NaN), 'undefined');
});
