import { test, eq } from '../lib/t.mjs';
import { sheetLink, readSheetLink } from '../../src/ui/share.js';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const PARTS = [
  'x', 'y', ' ', '\n', '\t', '\r\n', '=', '<=', '>=', '<', '>', '&', '"', "'", '%', '+', '#', '?', '/', '\\', '{', '}', '[', ']',
  '<script>alert(1)</script>', '</style><b>', '&amp;', '%41', '%zz', '%', 'é', 'ß', 'Ω', '中文', 'العربية', '😀', '👨‍👩‍👧', '\u202e', '\u0301',
  '\ud800', '\udc00', '\u0000', '\u2028', '\ufeff', 'maximize profit', '# comment', ['', '', ' comment'].join('/'), '5 kg', '1..12', '2026-02-30', '€ 5'
];

function randomSheet(rand, size) {
  let s = '';
  while (s.length < size) s += PARTS[Math.floor(rand() * PARTS.length)];
  return s.slice(0, size) + (rand() < 0.3 ? PARTS[Math.floor(rand() * PARTS.length)] : '');
}

test('P-hash: random sheets round trip through the link codec exactly', () => {
  const rand = rng(2026);
  for (let i = 0; i < 600; i++) {
    const sheet = randomSheet(rand, Math.floor(rand() * 400));
    const link = sheetLink('https://example.org/', sheet, Infinity);
    eq(readSheetLink(new URL(link).hash, Infinity), sheet, 'sheet ' + i);
  }
});

test('P-hash: twenty kilobyte sheets round trip', () => {
  const rand = rng(77);
  for (let i = 0; i < 12; i++) {
    const sheet = randomSheet(rand, 20000 + Math.floor(rand() * 500));
    const link = sheetLink('http://localhost:8080/index.html', sheet, Infinity);
    eq(readSheetLink(new URL(link).hash, Infinity), sheet, 'big sheet ' + i);
  }
});

test('P-hash: a link never reads back as a different sheet after truncation', () => {
  const rand = rng(9);
  for (let i = 0; i < 200; i++) {
    const sheet = randomSheet(rand, 20 + Math.floor(rand() * 200));
    const hash = new URL(sheetLink('https://example.org/', sheet, Infinity)).hash;
    const cut = hash.slice(0, hash.length - 1 - Math.floor(rand() * 3));
    const got = readSheetLink(cut, Infinity);
    eq(got === null || got === sheet, true, 'truncated link ' + i);
  }
});
