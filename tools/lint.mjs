import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, posix } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REGEX_KEYWORDS = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'instanceof', 'yield', 'await']);
const ID_START = /[\p{ID_Start}$_]/uy;
const ID_PART = /[\p{ID_Continue}$\u200c\u200d]+/uy;
const L6_EXEMPT = new Set(['src/engine/parse/phrases.js', 'src/engine/parse/statements.js', 'src/data/examples.js', 'src/data/spec.js', 'src/engine/diagnostics.js', 'src/engine/notes.js']);

export function scan(src) {
  const n = src.length;
  const code = src.split('');
  const strings = [];
  const comments = [];
  const stack = [];
  let i = 0, line = 1, prev = null;
  const blank = (a, b) => { for (let k = a; k < b; k++) if (code[k] !== '\n') code[k] = ' '; };
  const newlines = (a, b) => { let c = 0; for (let k = a; k < b; k++) if (src[k] === '\n') c++; return c; };
  const template = from => {
    let j = from;
    const startLine = line;
    while (j < n) {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === '`') {
        strings.push({ value: src.slice(from, j), line: startLine });
        blank(from, j);
        line += newlines(from, j);
        prev = { t: 's' };
        return j + 1;
      }
      if (src[j] === '$' && src[j + 1] === '{') {
        strings.push({ value: src.slice(from, j), line: startLine });
        blank(from, j);
        line += newlines(from, j);
        stack.push('tpl');
        prev = { t: 'p', v: '{' };
        return j + 2;
      }
      j++;
    }
    blank(from, n);
    return n;
  };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      let j = src.indexOf('\n', i);
      if (j < 0) j = n;
      comments.push({ text: src.slice(i, j), line });
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let j = src.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      comments.push({ text: src.slice(i, j), line });
      blank(i, j);
      line += newlines(i, j);
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      strings.push({ value: src.slice(i + 1, j), line });
      blank(i + 1, Math.min(j, n));
      line += newlines(i, Math.min(j, n));
      i = src[j] === c ? j + 1 : j;
      prev = { t: 's' };
      continue;
    }
    if (c === '`') { i = template(i + 1); continue; }
    if (c === '{') { stack.push('brace'); prev = { t: 'p', v: c }; i++; continue; }
    if (c === '}') {
      const top = stack.pop();
      if (top === 'tpl') { i = template(i + 1); continue; }
      prev = { t: 'p', v: c };
      i++;
      continue;
    }
    if (c === '/') {
      const regexOk = prev === null || (prev.t === 'p' && !')]}'.includes(prev.v)) || (prev.t === 'i' && REGEX_KEYWORDS.has(prev.v));
      if (regexOk) {
        let j = i + 1, cls = false;
        while (j < n && src[j] !== '\n') {
          if (src[j] === '\\') { j += 2; continue; }
          if (src[j] === '[') cls = true;
          else if (src[j] === ']') cls = false;
          else if (src[j] === '/' && !cls) break;
          j++;
        }
        blank(i + 1, Math.min(j, n));
        i = src[j] === '/' ? j + 1 : j;
        prev = { t: 's' };
        continue;
      }
      prev = { t: 'p', v: c };
      i++;
      continue;
    }
    ID_START.lastIndex = i;
    if (ID_START.test(src.slice(i, i + 2)) && (/[A-Za-z_$]/.test(c) || c.charCodeAt(0) > 127)) {
      ID_PART.lastIndex = 0;
      const m = ID_PART.exec(src.slice(i));
      const word = m[0];
      prev = { t: 'i', v: word };
      i += word.length;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let j = i + 1;
      while (j < n && /[0-9A-Za-z_.]/.test(src[j])) j++;
      prev = { t: 'n' };
      i = j;
      continue;
    }
    prev = { t: 'p', v: c };
    i++;
  }
  return { code: code.join(''), strings, comments };
}

export function scanCss(src) {
  const comments = [];
  let i = 0, line = 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') line++;
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      i = j + 1;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let j = src.indexOf('*/', i + 2);
      j = j < 0 ? n : j + 2;
      comments.push({ text: src.slice(i, j), line });
      for (let k = i; k < j; k++) if (src[k] === '\n') line++;
      i = j;
      continue;
    }
    i++;
  }
  return comments;
}

const lineStarts = text => {
  const out = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') out.push(i + 1);
  return out;
};

const lineAt = (starts, idx) => {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= idx) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
};

const importsOf = (text, code) => {
  const out = [];
  const lines = text.split('\n'), clines = code.split('\n');
  lines.forEach((l, i) => {
    if (!/^\s*import\b/.test(clines[i])) return;
    const m = /from\s+(['"])(.*?)\1/.exec(l) || /^\s*import\s+(['"])(.*?)\1/.exec(l);
    out.push({ spec: m ? m[2] : null, line: i + 1, text: l });
  });
  return out;
};

const resolveSpec = (file, spec) => (spec && spec.startsWith('.') ? posix.normalize(posix.join(posix.dirname(file), spec)) : null);

const topLevelAwait = code => {
  let depth = 0, sawAsync = false;
  const found = [];
  const re = /[{}();]|\b(?:async|await)\b/g;
  let m;
  while ((m = re.exec(code))) {
    const t = m[0];
    if (t === '{') depth++;
    else if (t === '}') depth--;
    else if (t === ';' && depth === 0) sawAsync = false;
    else if (t === 'async' && depth === 0) sawAsync = true;
    else if (t === 'await' && depth === 0 && !sawAsync) found.push(m.index);
  }
  return found;
};

const catchBodies = code => {
  const out = [];
  const re = /\bcatch\b/g;
  let m;
  while ((m = re.exec(code))) {
    let j = m.index + 5;
    while (j < code.length && /\s/.test(code[j])) j++;
    if (code[j] === '(') {
      let d = 0;
      for (; j < code.length; j++) {
        if (code[j] === '(') d++;
        else if (code[j] === ')' && --d === 0) { j++; break; }
      }
    }
    while (j < code.length && /\s/.test(code[j])) j++;
    if (code[j] !== '{') continue;
    let d = 0, k = j;
    for (; k < code.length; k++) {
      if (code[k] === '{') d++;
      else if (code[k] === '}' && --d === 0) break;
    }
    out.push({ index: m.index, body: code.slice(j, k + 1) });
  }
  return out;
};

const IMPORT_FORM = /^import \{ [A-Za-z_$][\w$]*(?: as [A-Za-z_$][\w$]*)?(?:, [A-Za-z_$][\w$]*(?: as [A-Za-z_$][\w$]*)?)* \} from '\.{1,2}\/[^']*\.js';$/;

export function lintSources(files, opts = {}) {
  const sheets = opts.sheets || [];
  const bad = [];
  const add = (rule, file, line, msg) => bad.push(rule + ' ' + file + (line ? ':' + line : '') + ' ' + msg);
  for (const [file, text] of Object.entries(files)) {
    const isCss = file.endsWith('.css');
    const isHtml = file.endsWith('.html');
    if (isCss) {
      for (const c of scanCss(text)) add('L15', file, c.line, 'comment');
      continue;
    }
    if (isHtml) {
      const re = /<!--/g;
      let m;
      const starts = lineStarts(text);
      while ((m = re.exec(text))) add('L15', file, lineAt(starts, m.index), 'comment');
      continue;
    }
    const { code, strings, comments } = scan(text);
    const starts = lineStarts(code);
    const find = (re, rule, msg, accept) => {
      let m;
      const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
      while ((m = g.exec(code))) if (!accept || accept(m)) add(rule, file, lineAt(starts, m.index), msg + ' (' + m[0].trim() + ')');
    };
    const inSrc = file.startsWith('src/');
    const inEngine = file.startsWith('src/engine/');
    const inTests = file.startsWith('tests/');
    for (const c of comments) add('L15', file, c.line, 'comment');
    if (inEngine) {
      if (file !== 'src/engine/audit/certify.js' && file !== 'src/engine/result.js') find(/\.trust\s*=(?!=)|\btrust\s*[:=](?!=)/, 'L1', 'trust is assigned only in audit/certify.js and result.js');
      find(/\bDate\.now\b|\bMath\.random\b/, 'L2', 'clock or randomness in the engine');
      if (file !== 'src/engine/model/lang.js') find(/\bnew\s+Date\s*\(/, 'L2', 'clock in the engine');
      const perf = [...code.matchAll(/\bperformance\.now\b/g)];
      if (file === 'src/engine/solve.js' ? perf.length > 2 : perf.length) add('L2', file, lineAt(starts, perf[0].index), 'performance.now outside the ms stamp in solve.js');
      find(/\b(?:document|window|localStorage|navigator)\b/, 'L3', 'browser global in the engine');
      find(/\b(?:caseId|corpus|golden|selftest|webdriver)\b/, 'L7', 'test-detecting identifier in the engine');
      for (const c of catchBodies(code)) if (!/\bthrow\b|\bdiag\(|\bnote\(/.test(c.body)) add('L8', file, lineAt(starts, c.index), 'catch swallows the error');
    }
    if (file === 'src/engine/audit/evaluate.js' || file === 'src/engine/audit/residual.js') {
      for (const im of importsOf(text, code)) {
        const r = resolveSpec(file, im.spec);
        if (r !== 'src/engine/parse/ast.js' && r !== 'src/engine/audit/evaluate.js') add('L4', file, im.line, 'the auditor imports ' + im.spec);
      }
    }
    if (file === 'tests/oracle/check-cert.mjs' || file.startsWith('tests/reference/')) {
      for (const im of importsOf(text, code)) {
        const r = resolveSpec(file, im.spec);
        if (r && (r === 'src' || r.startsWith('src/'))) add('L5', file, im.line, 'independent code imports ' + im.spec);
      }
    }
    if (inSrc) {
      for (const im of importsOf(text, code)) {
        const r = resolveSpec(file, im.spec);
        if (r && (r.startsWith('legacy/') || r.startsWith('tests/'))) add('L14', file, im.line, 'src imports ' + im.spec);
        if (!IMPORT_FORM.test(im.text.trim())) add('L10', file, im.line, 'import form is not `import { a, b as c } from \'./path.js\';`');
      }
      find(/\bexport\s+default\b|\bexport\s*\{|\bexport\s*\*|\bimport\s*\*/, 'L10', 'module syntax outside the allowed subset');
      find(/\bexport\s+(?!function\b|const\b|class\b)\S+/, 'L10', 'export form outside the allowed subset');
      if (inEngine) find(/\bimport\s*\(/, 'L10', 'dynamic import in the engine');
      for (const idx of topLevelAwait(code)) add('L10', file, lineAt(starts, idx), 'top-level await');
      const count = text.endsWith('\n') ? text.split('\n').length - 1 : text.split('\n').length;
      if (count > 600) add('L11', file, 0, count + ' lines, over 600');
      find(/\beval\s*\(|\bnew\s+Function\s*\(/, 'L12', 'dynamic code');
      const tl = text.split('\n');
      code.split('\n').forEach((l, i) => {
        if (/innerHTML\s*=/.test(l) && !/esc\(|[A-Za-z_$][\w$]*Html\b/.test(tl[i])) add('L12', file, i + 1, 'innerHTML without esc( or an Html builder');
      });
      find(/\bconsole\.log\b/, 'L13', 'console.log in src');
      if (!L6_EXEMPT.has(file)) {
        for (const s of strings) if (s.value.length > 12 && sheets.some(sh => sh.includes(s.value))) add('L6', file, s.line, 'string literal copies corpus sheet text: ' + JSON.stringify(s.value.slice(0, 30)));
      }
    }
    if (inTests) {
      find(/\b(?:xit|xtest|todo)\b|\.(?:skip|only)\b|\bskip\b/, 'L9', 'skipped or focused test');
      for (const c of comments) if (/^\s*(?:\/\/|\/\*)?\s*test\(/.test(c.text)) add('L9', file, c.line, 'commented-out test');
    }
  }
  return bad;
}

const walk = (root, dir, out) => {
  const full = join(root, dir);
  if (!existsSync(full)) return;
  for (const name of readdirSync(full)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const rel = dir ? dir + '/' + name : name;
    const st = statSync(join(root, rel));
    if (st.isDirectory()) walk(root, rel, out);
    else if (/\.(?:js|mjs|css)$/.test(name)) out.push(rel);
  }
};

export function lintAll(root = ROOT) {
  const names = [];
  for (const d of ['src', 'tools', 'tests']) walk(root, d, names);
  for (const f of ['sw.js']) if (existsSync(join(root, f))) names.push(f);
  if (existsSync(join(root, 'src', 'main.js')) && existsSync(join(root, 'index.html'))) names.push('index.html');
  const files = {};
  for (const f of names) files[f] = readFileSync(join(root, f), 'utf8');
  const sheets = [];
  const cdir = join(root, 'tests', 'corpus');
  if (existsSync(cdir)) {
    for (const f of readdirSync(cdir).filter(n => n.endsWith('.json') && n !== 'known-legacy-failures.json')) {
      for (const c of JSON.parse(readFileSync(join(cdir, f), 'utf8'))) if (typeof c.sheet === 'string') sheets.push(c.sheet);
    }
  }
  return lintSources(files, { sheets });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bad = lintAll();
  for (const b of bad) process.stdout.write(b + '\n');
  process.stdout.write(bad.length ? 'LINT FAIL ' + bad.length + '\n' : 'LINT ok\n');
  process.exit(bad.length ? 1 : 0);
}
