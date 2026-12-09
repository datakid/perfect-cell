import { readFileSync, existsSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

export const STATES = [
  { name: 'light sharp', dark: false, soft: false },
  { name: 'dark sharp', dark: true, soft: false },
  { name: 'light soft', dark: false, soft: true },
  { name: 'dark soft', dark: true, soft: true }
];

export const PAIRS = [
  { name: 'text on page', fg: '--ink', bg: '--bg', min: 4.5 },
  { name: 'text on card', fg: '--ink', bg: '--card', min: 4.5 },
  { name: 'muted text on page', fg: '--mute', bg: '--bg', min: 4.5 },
  { name: 'muted text on card', fg: '--mute', bg: '--card', min: 4.5 },
  { name: 'accent text on page', fg: '--acc', bg: '--bg', min: 4.5 },
  { name: 'accent text on card', fg: '--acc', bg: '--card', min: 4.5 },
  { name: 'key text on card', fg: '--key', bg: '--card', min: 4.5 },
  { name: 'error text on card', fg: '--bad', bg: '--card', min: 4.5 },
  { name: 'warning text on card', fg: '--warn', bg: '--card', min: 4.5 },
  { name: 'toast text', fg: '--bg', bg: '--ink', min: 4.5 },
  { name: 'line numbers', fg: '--mute', bg: '--card', alpha: '--faint', min: 4.5 },
  { name: 'placeholder', fg: '--mute', bg: '--card', alpha: '--faint', min: 4.5 },
  { name: 'focus ring on page', fg: '--acc', bg: '--bg', min: 3, kind: 'non-text' },
  { name: 'focus ring on card', fg: '--acc', bg: '--card', min: 3, kind: 'non-text' }
];

export function parseColor(text) {
  const t = text.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(t);
  if (m) return [...m[1]].map(c => parseInt(c + c, 16)).concat(1);
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/.exec(t);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  throw new SyntaxError('unsupported colour: ' + text);
}

export function blend(fg, bg, alpha = 1) {
  const a = fg[3] * alpha;
  return [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a)).concat(1);
}

export function luminance(c) {
  const lin = v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

export function ratio(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function extractStyle(source) {
  const blocks = [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]);
  return blocks.length ? blocks.join('\n') : source;
}

function rootRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  for (const m of text.matchAll(/(?<=^|[}{;])\s*(:root[^{}]*)\{([^{}]*)\}/g)) {
    const selector = m[1].trim();
    const attrs = [...selector.matchAll(/\[data-(theme|skin)=([a-z]+)\]/g)].map(a => [a[1], a[2]]);
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i > 0 && d.slice(0, i).trim().startsWith('--')) decls[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
    rules.push({ attrs, decls, specificity: 1 + attrs.length });
  }
  return rules;
}

export function resolveTokens(css, state) {
  const matches = rootRules(css).filter(r => r.attrs.every(([k, v]) => (k === 'theme' ? v === (state.dark ? 'dark' : 'light') : v === (state.soft ? 'soft' : 'sharp'))));
  matches.sort((a, b) => a.specificity - b.specificity);
  return Object.assign({}, ...matches.map(r => r.decls));
}

export function contrastReport(css, { states = STATES, pairs = PAIRS } = {}) {
  const rows = [];
  for (const state of states) {
    const tokens = resolveTokens(css, state);
    for (const pair of pairs) {
      const alphaToken = typeof pair.alpha === 'string';
      if (!(pair.fg in tokens) || !(pair.bg in tokens) || (alphaToken && !Number.isFinite(Number(tokens[pair.alpha])))) {
        rows.push({ state: state.name, pair: pair.name, ratio: null, min: pair.min, pass: false, missing: true });
        continue;
      }
      const bg = parseColor(tokens[pair.bg]);
      const fg = blend(parseColor(tokens[pair.fg]), bg, alphaToken ? Number(tokens[pair.alpha]) : pair.alpha === undefined ? 1 : pair.alpha);
      const r = ratio(fg, bg);
      rows.push({ state: state.name, pair: pair.name, ratio: r, min: pair.min, pass: r >= pair.min, missing: false });
    }
  }
  return { rows, failed: rows.filter(r => !r.pass) };
}

export function main(argv) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const candidates = argv[0] ? [argv[0]] : ['src/ui/styles.css', 'legacy/index.html', 'index.html'].map(f => root + f);
  const file = candidates.find(existsSync);
  if (!file) {
    console.log('CONTRAST no stylesheet found RESULT=FAIL');
    return 1;
  }
  const report = contrastReport(extractStyle(readFileSync(file, 'utf8')));
  for (const r of report.failed) console.log('FAIL ' + r.state + ' / ' + r.pair + ': ' + (r.missing ? 'token missing' : r.ratio.toFixed(2) + ' < ' + r.min));
  console.log('CONTRAST pairs=' + report.rows.length + ' fail=' + report.failed.length + ' RESULT=' + (report.failed.length ? 'FAIL' : 'PASS'));
  return report.failed.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
