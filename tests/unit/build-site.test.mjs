import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, eq, ok, throws } from '../lib/t.mjs';
import { siteFiles } from '../../tools/build.mjs';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const HTML = '<!doctype html><html><head><title>t</title></head><body>x</body></html>';

test('the site folder holds the page, the worker, the precache list, the manifest and the icons', () => {
  const { files } = siteFiles(ROOT, HTML);
  eq([...files.keys()].sort(), ['icons/icon.svg', 'icons/maskable.svg', 'index.html', 'manifest.webmanifest', 'precache.json', 'sw.js']);
  eq(files.get('manifest.webmanifest').equals(readFileSync(join(ROOT, 'manifest.webmanifest'))), true);
  eq(files.get('icons/icon.svg').equals(readFileSync(join(ROOT, 'icons/icon.svg'))), true);
});

test('the page links the manifest and names its worker once, inside the head', () => {
  const page = siteFiles(ROOT, HTML).files.get('index.html');
  const head = page.slice(page.indexOf('<head>'), page.indexOf('</head>'));
  eq(page.split('rel="manifest"').length - 1, 1);
  eq(page.split('name="pc-sw"').length - 1, 1);
  ok(head.includes('rel="manifest" href="manifest.webmanifest"') && head.includes('name="pc-sw" content="sw.js"'));
  ok(page.endsWith('<body>x</body></html>'));
});

test('the worker and the precache list share one version and the list names only files that exist', () => {
  const { version, files } = siteFiles(ROOT, HTML);
  ok(/^[0-9a-f]{12}$/.test(version));
  const worker = files.get('sw.js');
  eq(worker.split("const VERSION = '" + version + "';").length - 1, 1);
  eq(worker.includes("'dev'"), false);
  const list = JSON.parse(files.get('precache.json'));
  eq(list.version, version);
  eq(list.files[0], './');
  for (const f of list.files.slice(1)) ok(files.has(f), f);
  eq(list.files.includes('sw.js') || list.files.includes('precache.json'), false);
  eq(new Set(list.files).size, list.files.length);
});

test('the version is stable for the same input and changes with the page', () => {
  const a = siteFiles(ROOT, HTML).version;
  eq(siteFiles(ROOT, HTML).version, a);
  ok(siteFiles(ROOT, HTML.replace('x</body>', 'y</body>')).version !== a);
});

test('a page without a head is refused', () => {
  throws(() => siteFiles(ROOT, '<html><body></body></html>'), /no head/);
});
