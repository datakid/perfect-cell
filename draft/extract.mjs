import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const [source = 'index.html', target = 'draft/split'] = process.argv.slice(2);
const root = resolve(target);
const html = (await readFile(source, 'utf8')).replace(/\r\n/g, '\n');
const exports = 'build, solve, linear, simplex, milp, EXP, FN';
function locate(text, marker, from = 0) {
  const at = text.indexOf(marker, from);
  if (at < 0 || text.indexOf(marker, at + marker.length) >= 0) throw Error(`Expected one marker: ${marker}`);
  return at;
}
function extract(text, open, close, marker) {
  const start = locate(text, open);
  const end = text.indexOf(close, start + open.length);
  if (end < 0) throw Error(`Missing ${close}`);
  return [text.slice(start + open.length, end), text.slice(0, start) + marker + text.slice(end + close.length)];
}
const [css, shell] = extract(html, '<style>', '</style>', '<link rel="stylesheet" href="./app.css">');
const [script, page] = extract(shell, '<script>\n', '</script>', '<script type="module" src="./ui.mjs"></script>');
const seam = locate(script, 'const EX = [');
const uncomment = text => text.replace(/^\s*\/\/[^\r\n]*(?:\r?\n|$)/gm, '\n');
const engine = uncomment(script.slice(0, seam));
const ui = uncomment(script.slice(seam));
const safeInline = code => {
  if (/<\/?script\b|<!--/i.test(code)) throw Error('Unsafe inline script');
  return code;
};
if (/<\/style\b/i.test(css)) throw Error('Unsafe inline style');
const standalone = page.replace('<link rel="stylesheet" href="./app.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="./ui.mjs"></script>', () => `<script>${safeInline(`'use strict';\n${engine}\n${ui}`)}</script>`);
await mkdir(root, { recursive: true });
for (const [name, contents] of Object.entries({
  'index.html': page,
  'app.css': css,
  'engine.mjs': `${engine}\nexport { ${exports} };\n`,
  'ui.mjs': `import { ${exports} } from './engine.mjs';\n${ui}`,
  'perfect-cell.html': standalone
})) await writeFile(resolve(root, name), contents, { flag: 'wx' });
