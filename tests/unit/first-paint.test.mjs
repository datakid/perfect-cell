import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';
import { bundle, preloadLinks, withPreloads } from '../../tools/build.mjs';
import { EX } from '../../src/data/examples.js';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const page = readFileSync(join(ROOT, 'index.html'), 'utf8');

test('the page preloads exactly the modules the app imports', () => {
  eq(withPreloads(page, preloadLinks(ROOT)), page);
});

test('the sheet in the page is the first example', () => {
  eq(/<textarea[^>]*>([^<]*)<\/textarea>/.exec(page)[1], EX[0].t);
});

test('the single file carries no preload links', () => {
  ok(!bundle(ROOT).html.includes('modulepreload'));
});
