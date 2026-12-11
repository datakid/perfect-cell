import { test, eq, ok, near, throws } from '../lib/t.mjs';
import { writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseColor, blend, luminance, ratio, extractStyle, resolveTokens, contrastReport, main, STATES, PAIRS } from '../../tools/contrast.mjs';

const CSS = `
:root{--bg:#ffffff;--card:#f0f0f0;--ink:#000000;--mute:#767676;--acc:#0000ff}
:root[data-theme=dark]{--bg:#000000;--card:#101010;--ink:#ffffff;--mute:#aaaaaa;--acc:#8080ff}
:root[data-skin=soft]{--bg:#fffff0;--mute:#555555}
:root[data-skin=soft][data-theme=dark]{--bg:#0a0a00}
@media (prefers-color-scheme:dark){:root[data-theme=system]{--bg:#123456}}
`;

test('contrast ratio matches published WCAG values', () => {
  near(ratio(parseColor('#000'), parseColor('#fff')), 21, 1e-9);
  near(ratio(parseColor('#fff'), parseColor('#fff')), 1, 1e-9);
  near(ratio(parseColor('#767676'), parseColor('#ffffff')), 4.54, 1e-3);
  near(ratio(parseColor('#777777'), parseColor('#ffffff')), 4.48, 1e-3);
  near(ratio(parseColor('#ffffff'), parseColor('#767676')), ratio(parseColor('#767676'), parseColor('#ffffff')), 1e-12);
  near(luminance([255, 0, 0, 1]), 0.2126, 1e-12);
  near(luminance([0, 255, 0, 1]), 0.7152, 1e-12);
  near(luminance([0, 0, 255, 1]), 0.0722, 1e-12);
  near(luminance([255, 255, 255, 1]), 1, 1e-12);
  eq(luminance([0, 0, 0, 1]), 0);
});

test('colours parse in every form the stylesheet uses', () => {
  eq(parseColor('#abc'), [170, 187, 204, 1]);
  eq(parseColor('#0A6B58'), [10, 107, 88, 1]);
  eq(parseColor('rgba(16,22,21,.055)'), [16, 22, 21, 0.055]);
  eq(parseColor('rgb(1, 2, 3)'), [1, 2, 3, 1]);
  throws(() => parseColor('red'), /unsupported colour/);
  throws(() => parseColor('#12'), /unsupported colour/);
});

test('blending applies colour alpha and extra opacity over an opaque base', () => {
  eq(blend([0, 0, 0, 1], [255, 255, 255, 1], 0.5), [127.5, 127.5, 127.5, 1]);
  eq(blend([0, 0, 0, 0.5], [255, 255, 255, 1]), [127.5, 127.5, 127.5, 1]);
  eq(blend([0, 0, 0, 0.5], [255, 255, 255, 1], 0.5), [191.25, 191.25, 191.25, 1]);
  eq(blend([10, 20, 30, 1], [255, 255, 255, 1]), [10, 20, 30, 1]);
});

test('style blocks are extracted from html and plain css passes through', () => {
  eq(extractStyle('<html><style>a{}</style><p><style media=x>b{}</style></html>'), 'a{}\nb{}');
  eq(extractStyle('a{}'), 'a{}');
});

test('every state resolves its own tokens, later equal-specificity rules win, specific rules win last', () => {
  const [ls, ds, lso, dso] = STATES.map(s => resolveTokens(CSS, s));
  eq([ls['--bg'], ls['--mute']], ['#ffffff', '#767676']);
  eq([ds['--bg'], ds['--mute'], ds['--ink']], ['#000000', '#aaaaaa', '#ffffff']);
  eq([lso['--bg'], lso['--mute'], lso['--ink']], ['#fffff0', '#555555', '#000000']);
  eq([dso['--bg'], dso['--mute'], dso['--ink']], ['#0a0a00', '#555555', '#ffffff']);
});

test('a more specific rule wins even when it comes first', () => {
  const css = ':root[data-theme=dark]{--a:#111111}:root{--a:#222222}:root[data-skin=soft]{--b:#333333}:root{--b:#444444}';
  eq(STATES.map(s => resolveTokens(css, s)['--a']), ['#222222', '#111111', '#222222', '#111111']);
  eq(STATES.map(s => resolveTokens(css, s)['--b']), ['#444444', '#444444', '#333333', '#333333']);
});

test('a ratio exactly at the minimum passes', () => {
  const exact = ratio(parseColor('#767676'), parseColor('#ffffff'));
  const r = contrastReport(':root{--bg:#fff;--ink:#767676}', { states: [STATES[0]], pairs: [{ name: 'p', fg: '--ink', bg: '--bg', min: exact }] });
  eq(r.failed.length, 0);
  const above = contrastReport(':root{--bg:#fff;--ink:#767676}', { states: [STATES[0]], pairs: [{ name: 'p', fg: '--ink', bg: '--bg', min: exact + 1e-9 }] });
  eq(above.failed.length, 1);
});

test('the system theme rules never apply to a fixed state', () => {
  for (const s of STATES) ok(resolveTokens(CSS, s)['--bg'] !== '#123456');
});

test('consecutive rules on one line and comments do not hide rules', () => {
  const css = '/* x */:root{--a:#111111}:root[data-theme=dark]{--a:#222222}:root[data-skin=soft]{--a:#333333}';
  eq(STATES.map(s => resolveTokens(css, s)['--a']), ['#111111', '#222222', '#333333', '#333333']);
});

test('a report passes strong pairs, fails weak and missing ones, and honours opacity', () => {
  const strong = ':root{--bg:#fff;--card:#fff;--ink:#000;--mute:#000;--acc:#000;--key:#000;--bad:#000;--warn:#000}';
  const ok1 = contrastReport(strong, { states: [STATES[0]], pairs: PAIRS.filter(p => !p.alpha && p.fg !== '--bg') });
  eq(ok1.failed.length, 0);
  const faded = contrastReport(strong, { states: [STATES[0]], pairs: [{ name: 'faded', fg: '--mute', bg: '--card', alpha: 0.3, min: 4.5 }] });
  eq(faded.failed.length, 1);
  ok(faded.rows[0].ratio < 4.5 && faded.rows[0].ratio > 1);
  const missing = contrastReport(':root{--bg:#fff}', { states: [STATES[0]], pairs: [{ name: 'p', fg: '--ink', bg: '--bg', min: 4.5 }] });
  eq([missing.failed.length, missing.rows[0].missing, missing.rows[0].ratio], [1, true, null]);
  const weak = contrastReport(':root{--bg:#fff;--ink:#999}', { states: [STATES[0]], pairs: [{ name: 'p', fg: '--ink', bg: '--bg', min: 4.5 }] });
  eq(weak.failed.length, 1);
  const edge = contrastReport(':root{--bg:#fff;--ink:#767676}', { states: [STATES[0]], pairs: [{ name: 'p', fg: '--ink', bg: '--bg', min: 4.5 }] });
  eq(edge.failed.length, 0);
});

test('the pair table covers text, muted text, line numbers, placeholder and the focus ring', () => {
  const names = PAIRS.map(p => p.name);
  for (const n of ['text on page', 'muted text on card', 'line numbers', 'placeholder', 'focus ring on page']) ok(names.includes(n), n);
  ok(PAIRS.filter(p => p.kind === 'non-text').every(p => p.min === 3));
  ok(PAIRS.filter(p => p.kind !== 'non-text').every(p => p.min === 4.5));
});

test('the command line entry reports and returns the right status', () => {
  const dir = mkdtempSync(join(tmpdir(), 'contrast-'));
  const good = join(dir, 'good.css'), bad = join(dir, 'bad.css');
  const tokens = c => ':root{--bg:#fff;--card:#fff;--ink:#000;--mute:' + c + ';--acc:#000;--key:#000;--bad:#000;--warn:#000}:root[data-theme=dark]{--bg:#000;--card:#000;--ink:#fff;--mute:#fff;--acc:#fff;--key:#fff;--bad:#fff;--warn:#fff}';
  writeFileSync(good, tokens('#000'));
  writeFileSync(bad, tokens('#aaa'));
  const lines = [];
  const real = console.log;
  console.log = s => lines.push(s);
  let codes;
  try {
    codes = [main([bad]), main([join(dir, 'missing.css')])];
  } finally {
    console.log = real;
  }
  eq(codes, [1, 1]);
  ok(lines.some(l => l.startsWith('FAIL light sharp / muted text on page')));
  ok(lines.some(l => /^CONTRAST pairs=\d+ fail=\d+ RESULT=FAIL$/.test(l)));
  ok(lines.some(l => l.includes('no stylesheet found')));
});

test('the real stylesheet resolves four distinct themes and skins', () => {
  const file = new URL('../../src/ui/styles.css', import.meta.url);
  const css = extractStyle(readFileSync(file, 'utf8'));
  eq(STATES.map(s => resolveTokens(css, s)['--bg']), ['#f3f5f3', '#0a0d0d', '#f2efe6', '#0a0e0b']);
  for (const s of STATES) for (const p of PAIRS) ok(contrastReport(css, { states: [s], pairs: [p] }).rows[0].missing === false, s.name + ' ' + p.name);
});

test('every pair of the real stylesheet meets its minimum in all four states', () => {
  const css = extractStyle(readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8'));
  const report = contrastReport(css);
  eq(report.rows.length, STATES.length * PAIRS.length);
  eq(report.failed.map(r => r.state + ' / ' + r.pair + ': ' + (r.ratio && r.ratio.toFixed(2))), []);
});

test('an opacity given as a token is read per state and a missing or non-numeric token is reported', () => {
  const pair = [{ name: 'faint', fg: '--mute', bg: '--card', alpha: '--faint', min: 4.5 }];
  const base = '--bg:#fff;--card:#fff;--ink:#000;--mute:#000;';
  const css = ':root{' + base + '--faint:1}:root[data-theme=dark]{--faint:.1}';
  const light = contrastReport(css, { states: [STATES[0]], pairs: pair });
  const dark = contrastReport(css, { states: [STATES[1]], pairs: pair });
  eq([light.failed.length, dark.failed.length], [0, 1]);
  ok(light.rows[0].ratio > 20 && dark.rows[0].ratio < 2);
  const absent = contrastReport(':root{' + base + '}', { states: [STATES[0]], pairs: pair });
  eq([absent.failed.length, absent.rows[0].missing, absent.rows[0].ratio], [1, true, null]);
  const text = contrastReport(':root{' + base + '--faint:none}', { states: [STATES[0]], pairs: pair });
  eq([text.failed.length, text.rows[0].missing], [1, true]);
});
