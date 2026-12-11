import { test, eq, ok, throws } from '../lib/t.mjs';
import { sheetLink, readSheetLink, LINK_LIMIT } from '../../src/ui/share.js';

const base = 'https://example.org/app/index.html?selftest=1';

test('a link carries the sheet in the hash and reads back', () => {
  const sheet = 'price = 12\nmaximize profit by changing price';
  const link = sheetLink(base, sheet);
  ok(link.startsWith('https://example.org/app/index.html?selftest=1#'));
  eq(readSheetLink(new URL(link).hash), sheet);
  eq(readSheetLink(new URL(link).hash.slice(1)), sheet);
});

test('the sheet text never appears raw in the link', () => {
  const link = sheetLink(base, '<script>alert(1)</script>\n"quoted" & more');
  ok(!link.includes('<') && !link.includes('>') && !link.includes('"') && !link.includes(' ') && !link.includes('\n'));
});

test('existing hashes on the base url are replaced', () => {
  const link = sheetLink(base + '#old', 'x = 1');
  eq(readSheetLink(new URL(link).hash), 'x = 1');
  eq(link.split('#').length, 2);
});

test('the empty sheet round trips', () => {
  eq(readSheetLink(new URL(sheetLink(base, '')).hash), '');
});

test('the length limit returns null on write and on read', () => {
  const sheet = 'x'.repeat(9000);
  eq(sheetLink(base, sheet), null);
  const big = sheetLink(base, sheet, Infinity);
  ok(big.length > LINK_LIMIT);
  eq(readSheetLink(new URL(big).hash), null);
  eq(readSheetLink(new URL(big).hash, Infinity), sheet);
  const edge = sheetLink(base, 'y', 10);
  eq(edge, null);
});

test('only well formed links are read', () => {
  const enc = v => new URLSearchParams(v).toString();
  eq(readSheetLink(''), null);
  eq(readSheetLink('#'), null);
  eq(readSheetLink('#nothing'), null);
  eq(readSheetLink('#' + enc({ pc: '2', sheet: '"x"' })), null);
  eq(readSheetLink('#' + enc({ sheet: '"x"' })), null);
  eq(readSheetLink('#' + enc({ pc: '1' })), null);
  eq(readSheetLink('#pc=1&pc=1&sheet=%22x%22'), null);
  eq(readSheetLink('#pc=1&sheet=%22x%22&sheet=%22y%22'), null);
  eq(readSheetLink('#' + enc({ pc: '1', sheet: '{"a":1}' })), null);
  eq(readSheetLink('#' + enc({ pc: '1', sheet: '5' })), null);
  eq(readSheetLink('#' + enc({ pc: '1', sheet: 'null' })), null);
  eq(readSheetLink('#' + enc({ pc: '1', sheet: '[1]' })), null);
  eq(readSheetLink('#' + enc({ pc: '1', sheet: 'not json' })), null);
  eq(readSheetLink('#' + enc({ pc: '1', sheet: '"unterminated' })), null);
  eq(readSheetLink(undefined), null);
  eq(readSheetLink(null), null);
  eq(readSheetLink('#' + enc({ pc: '1', sheet: '"ok"', extra: 'ignored' })), 'ok');
});

test('a sheet must be text', () => {
  throws(() => sheetLink(base, 5), /text/);
  throws(() => sheetLink(base, null), /text/);
});

test('invalid base urls throw', () => {
  throws(() => sheetLink('not a url', 'x'));
});

test('lone surrogates and control characters survive', () => {
  for (const sheet of ['\ud800', 'a\udc00b', '\u0000', '\u2028\u2029', '\ufeff', 'e\u0301', '😀\ud83d', '\r\n\t']) {
    eq(readSheetLink(new URL(sheetLink(base, sheet, Infinity)).hash), sheet);
  }
});

test('the url parser leaves the stored hash alone', () => {
  const sheet = 'a+b = 5 % of 10\nc & d = 100#x';
  const link = sheetLink(['file:', '', '', 'home/me/perfect-cell.html'].join('/'), sheet);
  eq(readSheetLink(new URL(link).hash), sheet);
});
