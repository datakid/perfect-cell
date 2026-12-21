import { pathToFileURL } from 'node:url';
const [origPath, trunkPath, minePath] = process.argv.slice(2).map(p => pathToFileURL(p).href);
const engines = { orig: await import(origPath), trunk: await import(trunkPath), mine: await import(minePath) };
const P = 'maximize -2 - 2 * x - 3 * x^2 - 2 * x^3 - 3 * x^4 + 8 * x^5 + 1 * x^6';
const names = Array.from({ length: 40 }, (_, i) => 'v' + (i + 1));
const sheets = [
  P + '\nx between -5 and -3',
  P + '\nx between -3 and -5',
  P + '\nx >= -3\nx <= -5',
  P + '\nx between -4 and -4',
  P + '\nx >= -5\nx <= -3\nx <= -3\nx >= -5',
  P + '\nx > -5\nx < -3',
  P + '\nx is whole\nx between -5 and -3',
  P + '\nx in {-5, -4, -3}',
  P + '\nx between -5 and -3\nx^2 <= 16',
  P + '\nx between -5 and -3\ny = x + 1',
  P + '\nx between -5.5 and -3.25',
  P + '\nx between -50 and -30',
  P + '\nx <= -3',
  P + '\nxx between -5 and -3',
  P + '\nx between -5 and -3\nzz $$ 1',
  P.replace('maximize', 'minimize') + '\nx between -5 and -3',
  `maximize ${names.map(v => `${v}^5 + ${v}^6`).join(' + ')}\n${names.map(v => `${v} between -5 and -3`).join('\n')}`,
  'maximize 1 / x\nx between -2 and 2',
  'maximize 1 / (x - 0.3)\nx between 0 and 1',
  'minimize ln(x)\nx between 0 and 5',
  'maximize -ln(x)\nx between 0 and 1',
  'minimize x^0 + x\nx between 1 and 5',
  'minimize 0^0 * x\nx between 1 and 5',
];
for (const [i, sheet] of sheets.entries()) {
  const row = Object.entries(engines).map(([n, e]) => {
    const t = performance.now();
    try {
      const M = e.build(sheet), r = e.solve(M);
      const xs = Array.from(r.x || []).slice(0, 3).map(v => +v.toPrecision(6));
      return `${n}: ${r.status} ${r.trust} f=${r.f == null ? '-' : +r.f.toPrecision(6)} x=${xs.join(',')} ${Math.round(performance.now() - t)}ms`;
    } catch (err) {
      return `${n}: THREW ${err.message.slice(0, 60)}`;
    }
  });
  console.log(`## ${i + 1} ${sheet.replaceAll('\n', ' ; ').slice(0, 150)}\n${row.join('\n')}`);
}
