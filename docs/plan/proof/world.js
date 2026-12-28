const BASE = 'https://raw.githubusercontent.com/datakid/perfect-cell/385dd5acb8466931fca2d883885e7c0506618340/';
const texts = new Map();
const grab = (path, url) => { if (!texts.has(url)) texts.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(path + ' ' + r.status); return r.text(); })); return texts.get(url); };
export function world(patches = {}, local = {}) {
  const seen = new Map();
  const load = path => {
    if (!seen.has(path)) seen.set(path, (async () => {
      let text = await grab(path, local[path] || BASE + path);
      for (const [from, to] of patches[path] || []) { if (!text.includes(from)) throw new Error('patch missed ' + path + ': ' + from.slice(0, 50)); text = text.replace(from, () => to); }
      const specs = [...new Set([...text.matchAll(/from\s*['"](\.[^'"]+)['"]/g)].map(m => m[1]))];
      const urls = await Promise.all(specs.map(s => load(new URL(s, 'http://x/' + path).pathname.slice(1))));
      specs.forEach((s, i) => { text = text.split("'" + s + "'").join("'" + urls[i] + "'"); });
      return URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
    })());
    return seen.get(path);
  };
  return async path => import(await load(path));
}
export const json = path => grab(path, BASE + path).then(JSON.parse);
export const FAST = {
  'src/engine/parse/statements.js': [['export function statement(line) {', String.raw`const FLAT = /^[\w\s.+\-*<>=]+$/;
const WORDS = /\b(?:tolerance|budget|by|changing|varying|adjusting|vary|change|adjust|find|solve|what|unknowns?|integers?|whole|between|is|are|equals?|equal|maximi[sz]e|minimi[sz]e|max|min|make|possible|greater|at|no|not|less|up|more|above|below|under|plus|minus|times|multiplied|divided|squared|cubed|percent|if|to)\b/i;
const DATED = /\d{4}-\d\d-\d\d|\.\./;
const PIECE = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)|([A-Za-z_]\w*)|(<=|>=|=<|=>|==|[^\s]))/iy;

function flatTokens(line) {
  const out = [];
  const end = line.trimEnd().length;
  PIECE.lastIndex = 0;
  while (PIECE.lastIndex < end) {
    const m = PIECE.exec(line);
    const to = PIECE.lastIndex;
    const s = m[1] || m[2] || m[3];
    out.push({ t: m[1] ? 'num' : m[2] ? 'name' : 'op', v: m[1] ? +s : s, text: s, raw: s, from: to - s.length, to });
  }
  return out;
}

export function statement(line) {
  if (FLAT.test(line) && /\S/.test(line) && !WORDS.test(line) && !DATED.test(line)) return { k: 'rel', tokens: flatTokens(line), vary: [], varySpans: [], comment: null, currency: [] };`]],
  'src/engine/parse/lexer.js': [['export function expandPhrases(tokens) {', "export function expandPhrases(tokens) {\n  if (!tokens.some(k => k.t === 'phrase')) return tokens;"]],
  'src/engine/solve.js': [
    ["import { solveKernel } from './solvers/lp/kernel.js';", "import { solveKernel } from './solvers/lp/kernel.js';\nimport { solveInterior } from './solvers/lp/interior.js';"],
    ['const first = size >= BOXED_SIZE ? solveKernel(form, box) : null;', "const inner = size >= BOXED_SIZE ? solveInterior(form, box) : null;\n  globalThis.INNER = inner && inner.status;\n  const first = inner && inner.status === 'optimal' ? inner : size >= BOXED_SIZE ? solveKernel(form, box) : null;"]
  ],
  'src/engine/parse/phrases.js': [
    ['export function normalize(src) {', "const REWRITES = /[≤⩽≥⩾×·÷−–$€£]|%\\s*of\\b|\\b(?:greater|at|no|not|less|up|more|above|below|under|plus|minus|times|multiplied|divided|squared|cubed)\\b|percent\\b/i;\n\nexport function normalize(src) {\n  if (!REWRITES.test(src.text)) return { ...src, currency: [] };"]
  ],
  'src/engine/model/build.js': [
    ["import { parse, ParseError } from '../parse/parser.js';", "import { parse as parseTokens, ParseError } from '../parse/parser.js';"],
    ['const isRel = k =>', "let trees = new WeakMap();\n\nfunction parse(tokens, line) {\n  const key = tokens[0];\n  const known = key && trees.get(key);\n  if (known && known.line === line && known.last === tokens[tokens.length - 1] && known.count === tokens.length) return known.ast;\n  const ast = parseTokens(tokens, line);\n  if (key) trees.set(key, { ast, line, last: tokens[tokens.length - 1], count: tokens.length });\n  return ast;\n}\n\nconst isRel = k =>"]
  ]
};
export const LOCAL = { 'src/engine/solvers/lp/interior.js': new URL('../reference/interior.js', import.meta.url).href, 'src/engine/solvers/lp/dense.js': new URL('../reference/dense.js', import.meta.url).href };
