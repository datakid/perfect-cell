import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join, posix } from 'node:path';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT = /^import \{ (.+) \} from '(\.{1,2}\/[^']*\.js)';$/;
const EXPORT = /^export (?:function|const|class) ([A-Za-z_$][\w$]*)/;
const BEGIN = '/*ENGINE-BEGIN*/';
const END = '/*ENGINE-END*/';
const WORKER_ENTRY = 'src/worker.js';
const SOURCE_CONST = "const PERFECT_CELL_SOURCE = typeof document === 'undefined' ? '' : document.currentScript.textContent;";

const PRELOAD = /<link rel="modulepreload" href="[^"]*">\n/g;

export function preloadLinks(root = ROOT) {
  const paths = collect(root, ['src/main.js']).order.filter(p => p !== 'src/main.js').sort();
  return ['src/main.js', ...paths].map(p => '<link rel="modulepreload" href="' + p + '">\n').join('');
}

export function withPreloads(html, links) {
  return html.replace(PRELOAD, '').replace('</head>', () => links + '</head>');
}

const idOf = path => '__m_' + path.replace(/^src\//, '').replace(/\.js$/, '').replace(/[^A-Za-z0-9]/g, '_');

export function parseModule(path, text) {
  const imports = [];
  const exports = [];
  const body = [];
  for (const line of text.split('\n')) {
    const im = IMPORT.exec(line);
    if (im) {
      const from = posix.normalize(posix.join(posix.dirname(path), im[2]));
      const names = im[1].split(', ').map(p => {
        const [name, alias] = p.split(' as ');
        return { name, alias: alias || name };
      });
      imports.push({ from, names });
      continue;
    }
    if (/^\s*import\b/.test(line)) throw new Error(path + ': unsupported import form: ' + line);
    const ex = EXPORT.exec(line);
    if (ex) {
      exports.push(ex[1]);
      body.push(line.slice('export '.length));
    } else {
      if (/^export\b/.test(line)) throw new Error(path + ': unsupported export form: ' + line);
      body.push(line);
    }
  }
  return { path, imports, exports, body: body.join('\n').replace(/^\n+/, '').replace(/\s+$/, '') };
}

export function collect(root, entries) {
  const modules = new Map();
  const order = [];
  const state = new Map();
  const visit = (path, chain) => {
    if (state.get(path) === 2) return;
    if (state.get(path) === 1) throw new Error('import cycle: ' + [...chain, path].join(' -> '));
    state.set(path, 1);
    if (!modules.has(path)) {
      if (!existsSync(join(root, path))) throw new Error('missing module ' + path + (chain.length ? ' imported by ' + chain[chain.length - 1] : ''));
      modules.set(path, parseModule(path, readFileSync(join(root, path), 'utf8')));
    }
    for (const im of modules.get(path).imports) visit(im.from, [...chain, path]);
    state.set(path, 2);
    order.push(path);
  };
  for (const e of entries) visit(e, []);
  return { modules, order };
}

export function emit(mod, modules) {
  const lines = ["'use strict';"];
  for (const im of mod.imports) {
    const dep = modules.get(im.from);
    for (const n of im.names) if (!dep.exports.includes(n.name)) throw new Error(mod.path + ' imports ' + n.name + ' which ' + im.from + ' does not export');
    lines.push('const { ' + im.names.map(n => (n.alias === n.name ? n.name : n.name + ': ' + n.alias)).join(', ') + ' } = ' + idOf(im.from) + ';');
  }
  lines.push(mod.body);
  lines.push('return { ' + mod.exports.join(', ') + ' };');
  return 'const ' + idOf(mod.path) + ' = (() => {\n' + lines.join('\n') + '\n})();';
}

export function bundle(root = ROOT) {
  const engine = collect(root, ['src/engine/index.js']);
  const worker = collect(root, ['src/worker.js']);
  const app = collect(root, ['src/main.js']);
  const all = new Map([...engine.modules, ...worker.modules, ...app.modules]);
  const engineText = engine.order.map(p => emit(engine.modules.get(p), all)).join('\n');
  const shared = worker.order.filter(p => !engine.modules.has(p) && p !== WORKER_ENTRY);
  const rest = app.order.filter(p => !engine.modules.has(p) && !shared.includes(p));
  const sharedText = shared.map(p => emit(worker.modules.get(p), all)).join('\n');
  const appText = rest.map(p => emit(app.modules.get(p), all)).join('\n');
  const workerText = emit(worker.modules.get(WORKER_ENTRY), all);
  const script = SOURCE_CONST + '\n' + BEGIN + '\n' + engineText + '\n' + END + '\n' + sharedText + '\nif (typeof document === \'undefined\') {\n' + workerText + '\n} else {\n' + appText + '\n}';
  if (script.includes('</script')) throw new Error('bundled code contains a closing script tag');
  const css = readFileSync(join(root, 'src', 'ui', 'styles.css'), 'utf8').replace(/\s+$/, '');
  let html = readFileSync(join(root, 'index.html'), 'utf8');
  const link = '<link rel="stylesheet" href="src/ui/styles.css">';
  const tag = '<script type="module" src="src/main.js"></script>';
  if (!html.includes(link) || !html.includes(tag)) throw new Error('index.html lacks the stylesheet link or the module script tag');
  html = html.replace(PRELOAD, '').replace(link, () => '<style>\n' + css + '\n</style>').replace(tag, () => '<script>\n' + script + '\n</script>');
  return { html, engine: engineText, engineEntry: idOf('src/engine/index.js'), script };
}

export function engineFromDist(html) {
  const a = html.indexOf(BEGIN), b = html.indexOf(END);
  if (a < 0 || b < a) throw new Error('engine markers not found');
  const source = html.slice(a + BEGIN.length, b);
  const context = vm.createContext({ performance });
  return new vm.Script(source + '\n;' + idOf('src/engine/index.js') + ';').runInContext(context);
}

const DEV_VERSION = "const VERSION = 'dev';";
const SITE_ASSETS = ['manifest.webmanifest', 'icons/icon.svg', 'icons/maskable.svg'];

export function siteFiles(root = ROOT, html = bundle(root).html) {
  if (!html.includes('</head>')) throw new Error('index.html has no head to extend');
  const page = html.replace('</head>', () => '<link rel="manifest" href="manifest.webmanifest">\n<meta name="pc-sw" content="sw.js">\n</head>');
  const worker = readFileSync(join(root, 'sw.js'), 'utf8');
  if (worker.split(DEV_VERSION).length !== 2) throw new Error('sw.js must carry its version exactly once');
  const files = new Map([['index.html', page]]);
  for (const name of SITE_ASSETS) files.set(name, readFileSync(join(root, name)));
  const hash = createHash('sha256');
  for (const name of [...files.keys()].sort()) hash.update(name).update('\0').update(files.get(name)).update('\0');
  const version = hash.update(worker).digest('hex').slice(0, 12);
  const listed = ['./', ...files.keys()];
  files.set('sw.js', worker.replace(DEV_VERSION, () => "const VERSION = '" + version + "';"));
  files.set('precache.json', JSON.stringify({ version, files: listed }, null, 2) + '\n');
  return { version, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes('--site')) {
  const dir = process.argv[process.argv.indexOf('--site') + 1];
  if (!dir || dir.startsWith('--')) throw new Error('--site needs a target folder');
  const { version, files } = siteFiles(ROOT);
  for (const [name, data] of files) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), data);
  }
  process.stdout.write('wrote ' + files.size + ' files to ' + dir + ' (version ' + version + ')\n');
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { html } = bundle(ROOT);
  const target = join(ROOT, 'dist', 'perfect-cell.html');
  const entry = join(ROOT, 'index.html');
  const page = readFileSync(entry, 'utf8');
  const linked = withPreloads(page, preloadLinks(ROOT));
  if (process.argv.includes('--check')) {
    const same = linked === page && existsSync(target) && readFileSync(target, 'utf8') === html;
    process.stdout.write(same ? 'dist is current\n' : 'DIST IS STALE: run node tools/build.mjs\n');
    process.exit(same ? 0 : 1);
  }
  if (linked !== page) writeFileSync(entry, linked);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, html);
  process.stdout.write('wrote dist/perfect-cell.html (' + html.length + ' bytes)\n');
}
