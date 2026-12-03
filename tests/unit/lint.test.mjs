import { test, eq, ok } from '../lib/t.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { scan, scanCss, lintSources } from '../../tools/lint.mjs';

const rules = (files, opts) => lintSources(files, opts).map(l => l.split(' ')[0]);
const has = (files, rule, opts) => rules(files, opts).includes(rule);
const clean = (files, opts) => eq(lintSources(files, opts), []);

test('scan blanks comments and string contents and keeps line numbers', () => {
  const s = scan("const a = 'x // y';\n// note\nconst b = \"/* z */\"; /* c\n d */ let q;\n");
  eq(s.comments.map(c => c.line), [2, 3]);
  eq(s.strings.map(t => t.value), ['x // y', '/* z */']);
  eq(s.code.split('\n').length, 5);
  ok(!s.code.includes('note'));
  ok(!s.code.includes('x // y'));
  ok(s.code.includes('let q'));
});

test('scan tells regex literals from division', () => {
  const s = scan("const r = /a\\/b[/]c/g; const d = 8 / 2 / 1; const t = x.test(/\\/\\//);\n// real\n");
  eq(s.comments.length, 1);
  ok(s.code.includes('8 / 2 / 1'));
  eq(s.comments[0].line, 2);
});

test('scan follows template literals and nested interpolation', () => {
  const s = scan('const a = `one ${ b + `two ${c}` } // not a comment`;\nconst d = 1; // real\n');
  eq(s.comments.length, 1);
  eq(s.comments[0].line, 2);
  ok(s.code.includes('b +'));
  ok(s.code.includes('c'));
  ok(!s.code.includes('not a comment'));
});

test('scan survives unterminated input without looping', () => {
  scan("const a = 'abc");
  scan('const a = `abc');
  scan('/* open');
  scan('const r = /abc');
  ok(true);
});

test('scanCss finds comments but not strings or urls', () => {
  eq(scanCss('a { content: "/* no */"; background: url("x/*y"); }\n/* yes */\nb {}').map(c => c.line), [2]);
  eq(scanCss('a{}'), []);
});

test('L15 flags comments in js, css and html but not in strings', () => {
  ok(has({ 'tools/a.mjs': '// hi\nconst a = 1;\n' }, 'L15'));
  ok(has({ 'tools/a.mjs': 'const a = 1; /* hi */\n' }, 'L15'));
  ok(has({ 'src/ui/styles.css': '/* hi */ a { color: red; }' }, 'L15'));
  ok(has({ 'index.html': '<!-- hi --><p>x</p>' }, 'L15'));
  clean({ 'tools/a.mjs': "const a = 'http://x'; const r = /\\/\\//;\n" });
});

test('L1 allows trust assignment only in certify.js and result.js', () => {
  const src = 'export function f(r) { r.trust = 1; return { trust: 2 }; }\n';
  ok(has({ 'src/engine/solve.js': src }, 'L1'));
  clean({ 'src/engine/audit/certify.js': src });
  clean({ 'src/engine/result.js': src });
  clean({ 'src/engine/solve.js': 'export function f(r) { return r.trust === 1 && r.trust !== 2; }\n' });
  clean({ 'src/engine/solve.js': "export const a = 'trust: x';\n" });
});

test('L2 forbids clocks and randomness, with the documented exceptions', () => {
  ok(has({ 'src/engine/a.js': 'export const a = Date.now();\n' }, 'L2'));
  ok(has({ 'src/engine/a.js': 'export const a = Math.random();\n' }, 'L2'));
  ok(has({ 'src/engine/a.js': 'export const a = new Date(1);\n' }, 'L2'));
  ok(has({ 'src/engine/a.js': 'export const a = performance.now();\n' }, 'L2'));
  clean({ 'src/engine/model/lang.js': 'export const a = new Date(1);\n' });
  clean({ 'src/engine/solve.js': 'export const a = performance.now();\nexport const b = performance.now();\n' });
  ok(has({ 'src/engine/solve.js': 'export const a = performance.now() + performance.now() + performance.now();\n' }, 'L2'));
  clean({ 'src/engine/a.js': "export const a = 'Date.now Math.random';\n" });
});

test('L3 and L7 forbid browser globals and test-detecting names in the engine only', () => {
  ok(has({ 'src/engine/a.js': 'export const a = document.title;\n' }, 'L3'));
  ok(has({ 'src/engine/a.js': 'export const a = window.x;\n' }, 'L3'));
  ok(has({ 'src/engine/a.js': 'export const a = navigator.webdriver;\n' }, 'L3'));
  ok(has({ 'src/engine/a.js': 'export const caseId = 1;\n' }, 'L7'));
  ok(has({ 'src/engine/a.js': 'export const corpus = 1;\n' }, 'L7'));
  clean({ 'src/ui/a.js': 'export const a = document.title;\n' });
  clean({ 'src/engine/a.js': 'export const documents = 1, windowSize = 2;\n' });
});

test('L4 limits the auditor to ast.js and its sibling', () => {
  const bad = "import { f } from '../eval/float.js';\nexport function g() { return f; }\n";
  ok(has({ 'src/engine/audit/evaluate.js': bad }, 'L4'));
  ok(has({ 'src/engine/audit/residual.js': "import { f } from '../solvers/lm.js';\nexport const g = f;\n" }, 'L4'));
  ok(has({ 'src/engine/audit/residual.js': "import { f } from '../num/linalg.js';\nexport const g = f;\n" }, 'L4'));
  clean({ 'src/engine/audit/residual.js': "import { f } from './evaluate.js';\nimport { K } from '../parse/ast.js';\nexport const g = f + K;\n" });
});

test('L5 keeps references and the certificate checker independent of src', () => {
  ok(has({ 'tests/reference/hp.mjs': "import { a } from '../../src/engine/x.js';\nexport const b = a;\n" }, 'L5'));
  ok(has({ 'tests/oracle/check-cert.mjs': "import { a } from '../../src/engine/num/rational.js';\nexport const b = a;\n" }, 'L5'));
  clean({ 'tests/reference/hp.mjs': "import { a } from './brute.mjs';\nimport { b } from 'node:fs';\nexport const c = a + b;\n" });
});

test('L6 flags long strings copied from corpus sheets, except in exempt files', () => {
  const sheets = ['maximize profit by changing price\nx = 1'];
  ok(has({ 'src/engine/a.js': "export const a = 'maximize profit by changing';\n" }, 'L6', { sheets }));
  clean({ 'src/engine/a.js': "export const a = 'maximize';\n" }, { sheets });
  clean({ 'src/engine/parse/phrases.js': "export const a = 'maximize profit by changing';\n" }, { sheets });
  clean({ 'src/engine/a.js': "export const a = 'something unrelated entirely';\n" }, { sheets });
});

test('L8 requires every engine catch to rethrow or record', () => {
  ok(has({ 'src/engine/a.js': 'export function f() { try { g(); } catch (e) { return null; } }\n' }, 'L8'));
  ok(has({ 'src/engine/a.js': 'export function f() { try { g(); } catch { } }\n' }, 'L8'));
  clean({ 'src/engine/a.js': 'export function f() { try { g(); } catch (e) { throw e; } }\n' });
  clean({ 'src/engine/a.js': 'export function f() { try { g(); } catch (e) { diag(1); } }\n' });
  clean({ 'src/engine/a.js': 'export function f() { try { g(); } catch (e) { if (x) { note(2); } } }\n' });
  clean({ 'src/ui/a.js': 'export function f() { try { g(); } catch (e) { return null; } }\n' });
});

test('L9 forbids skipped, focused and commented-out tests', () => {
  ok(has({ 'tests/unit/a.test.mjs': 'test.skip("x", () => {});\n' }, 'L9'));
  ok(has({ 'tests/unit/a.test.mjs': 'test.only("x", () => {});\n' }, 'L9'));
  ok(has({ 'tests/unit/a.test.mjs': 'xit("x", () => {});\n' }, 'L9'));
  ok(has({ 'tests/unit/a.test.mjs': 'const todo = 1;\n' }, 'L9'));
  ok(has({ 'tests/unit/a.test.mjs': '// test("x", () => {});\n' }, 'L9'));
  clean({ 'tests/unit/a.test.mjs': 'const skipped = 1, onlyOne = 2;\n' });
});

test('L10 enforces the module syntax subset in src', () => {
  ok(has({ 'src/a.js': 'export default 1;\n' }, 'L10'));
  ok(has({ 'src/a.js': 'const a = 1;\nexport { a };\n' }, 'L10'));
  ok(has({ 'src/a.js': "export * from './b.js';\n" }, 'L10'));
  ok(has({ 'src/a.js': "import * as b from './b.js';\nexport const c = b;\n" }, 'L10'));
  ok(has({ 'src/a.js': "import b from './b.js';\nexport const c = b;\n" }, 'L10'));
  ok(has({ 'src/a.js': "import { b } from './b';\nexport const c = b;\n" }, 'L10'));
  ok(has({ 'src/a.js': "import { b } from 'node:fs';\nexport const c = b;\n" }, 'L10'));
  ok(has({ 'src/a.js': 'export let a = 1;\n' }, 'L10'));
  ok(has({ 'src/engine/a.js': "export async function f() { return import('./b.js'); }\n" }, 'L10'));
  ok(has({ 'src/a.js': 'await g();\nexport const a = 1;\n' }, 'L10'));
  clean({ 'src/a.js': "import { b, c as d } from './b.js';\nexport const e = b + d;\nexport function f() {}\nexport class G {}\n" });
  clean({ 'src/a.js': 'export const f = async () => await g();\nexport const h = async function () { await g(); };\n' });
  ok(has({ 'src/a.js': 'export async function h() { await g(); }\n' }, 'L10'));
});

test('L11 caps src files at 600 lines', () => {
  const lines = n => 'export const a = 1;\n'.repeat(n);
  ok(has({ 'src/a.js': lines(601) }, 'L11'));
  clean({ 'src/a.js': lines(600) });
  clean({ 'tools/a.mjs': lines(700) });
});

test('L12 forbids dynamic code and unescaped innerHTML', () => {
  ok(has({ 'src/a.js': 'export const a = eval("1");\n' }, 'L12'));
  ok(has({ 'src/a.js': 'export const a = new Function("return 1");\n' }, 'L12'));
  ok(has({ 'src/a.js': 'export function f(el, s) { el.innerHTML = s; }\n' }, 'L12'));
  clean({ 'src/a.js': 'export function f(el, s) { el.innerHTML = esc(s); }\n' });
  clean({ 'src/a.js': 'export function f(el, s) { el.innerHTML = rowHtml(s); }\n' });
});

test('L13 and L14 forbid console.log and imports of legacy or tests in src', () => {
  ok(has({ 'src/a.js': 'export function f() { console.log(1); }\n' }, 'L13'));
  clean({ 'tests/a.mjs': 'console.log(1);\n' });
  ok(has({ 'src/a.js': "import { x } from '../legacy/index.js';\nexport const y = x;\n" }, 'L14'));
  ok(has({ 'src/a.js': "import { x } from '../tests/lib/t.js';\nexport const y = x;\n" }, 'L14'));
});

test('violations carry the rule id, file and line', () => {
  const out = lintSources({ 'src/engine/a.js': 'export const a = 1;\nexport const b = Date.now();\n' });
  eq(out.length, 1);
  ok(out[0].startsWith('L2 src/engine/a.js:2 '));
});

test('a clean file passes every rule', () => {
  clean({ 'src/engine/a.js': "import { b } from './b.js';\nexport function f(x) { try { return b(x); } catch (e) { throw e; } }\n", 'tests/unit/a.test.mjs': "import { test } from '../lib/t.mjs';\ntest('a', () => {});\n" });
});

test('scan reads identifiers, so a division after a name is not a regex', () => {
  const s = scan('const a = b.feas / 10; const c = d(e / 2, f / g); x = polish(C, r.x);\nconst z = i / 3 / j;\n');
  ok(s.code.includes('polish'));
  ok(s.code.includes('x = polish'));
  ok(s.code.includes('i / 3 / j'));
  eq(s.comments, []);
  const after = scan('if (a) { return /x/.test(b); }\nconst k = v / w;\n');
  ok(after.code.includes('v / w'));
  ok(!after.code.includes('/x/'));
  const kw = scan('const q = typeof /a/ === "x"; const r = n / 2; // tail\n');
  eq(kw.comments.length, 1);
  ok(kw.code.includes('n / 2'));
});

test('scan keeps unicode identifiers and dollar names', () => {
  const s = scan('const $el = naïve / 2; const _x1 = $el / 3;\n');
  ok(s.code.includes('naïve / 2'));
  ok(s.code.includes('$el / 3'));
});

test('scan loses no declared names on real code', () => {
  const files = ['tests/oracle/legacy.js', 'tools/check.mjs', 'tools/lint.mjs', 'tests/reference/hp.mjs'];
  for (const f of files) {
    const text = readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
    const { code } = scan(text);
    const declared = [...text.matchAll(/^(?:export )?(?:async )?(?:function|const|let) ([A-Za-z_$][\w$]*)/gm)].map(m => m[1]);
    ok(declared.length > 5, f);
    for (const name of declared) ok(code.includes(name), f + ' lost ' + name);
    if (f !== 'tests/oracle/legacy.js' && f !== 'tests/reference/hp.mjs') continue;
    const bodies = [...text.matchAll(/\b([A-Za-z_$][\w$]*)\(/g)].map(m => m[1]).filter(n => !['if', 'for', 'while', 'switch', 'catch', 'function', 'return'].includes(n));
    let missing = 0;
    for (const name of bodies) if (!code.includes(name + '(') && text.indexOf("'" + name + "(") < 0 && text.indexOf('"' + name + '(') < 0) missing++;
    ok(missing < Math.max(3, bodies.length * 0.02), f + ' blanked ' + missing + ' of ' + bodies.length + ' calls');
  }
});

test('scan blanks no more than strings, comments and regexes: whole src and tools stay mostly intact', () => {
  for (const dir of ['src/engine', 'tools']) {
    for (const f of readdirSync(new URL('../../' + dir, import.meta.url)).filter(n => /\.m?js$/.test(n))) {
      const text = readFileSync(new URL('../../' + dir + '/' + f, import.meta.url), 'utf8');
      const { code } = scan(text);
      const kept = code.replace(/\s/g, '').length / Math.max(1, text.replace(/\s/g, '').length);
      ok(kept > 0.55, dir + '/' + f + ' kept only ' + kept.toFixed(2));
    }
  }
});
